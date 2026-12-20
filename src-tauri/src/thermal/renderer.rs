use base64::{engine::general_purpose::STANDARD, Engine as _};
use image::GenericImageView;
use qrcode::{QrCode, Version, EcLevel};
use tiny_skia::*;

use crate::thermal::models::{ThermalInvoice, ThermalPrinterConfig};
use crate::thermal::shaper::{TextAlign, TextShaper};

const DEFAULT_FBR_LOGO_BASE64: &str = include_str!("fbr_logo.txt");

pub struct ThermalRenderer {
    shaper: TextShaper,
}

impl ThermalRenderer {
    pub fn new() -> Result<Self, String> {
        let shaper = TextShaper::new()?;
        Ok(Self { shaper })
    }

    /// Renders an invoice into a 203 DPI raster Pixmap
    pub fn render(&self, invoice: &ThermalInvoice, config: &ThermalPrinterConfig) -> Result<Pixmap, String> {
        let is_58mm = config.paper_size.as_deref() == Some("Mm58");
        let width = if is_58mm { 384 } else { 576 };
        let logo_scale = config.logo_scale.unwrap_or(100).clamp(25, 300) as f32 / 100.0;

        // Two passes:
        // Pass 1: compute layout and total required canvas height
        let height = self.layout_pass(invoice, width, logo_scale, false, &mut None)? as u32;

        // Pass 2: render into the allocated Pixmap
        let mut pixmap = Pixmap::new(width, height)
            .ok_or_else(|| format!("Failed to create pixmap of size {}x{}", width, height))?;
        pixmap.fill(Color::WHITE);

        self.layout_pass(invoice, width, logo_scale, true, &mut Some(&mut pixmap))?;

        Ok(pixmap)
    }

    /// Single unified pass for measurement and rendering
    fn layout_pass(
        &self,
        invoice: &ThermalInvoice,
        width: u32,
        logo_scale: f32,
        render: bool,
        pixmap_opt: &mut Option<&mut Pixmap>,
    ) -> Result<f32, String> {
        let w = width as f32;
        let mut y = 0.0; // No leading feed before content starts

        let is_compact = width <= 384;
        let font_title = if is_compact { 28.0 } else { 34.0 };
        let font_header = if is_compact { 22.0 } else { 26.0 };
        let font_body = if is_compact { 16.0 } else { 19.0 };
        let font_items_table = font_body + 4.0;
        let font_small = if is_compact { 14.0 } else { 16.0 };
        let font_large = if is_compact { 22.0 } else { 27.0 };
        let font_business_info = if is_compact { 17.0 } else { 20.0 };

        let left_margin = if is_compact { 8.0 } else { 12.0 };
        let right_margin = w - left_margin;
        let center_x = w / 2.0;

        // Urdu invoice: Urdu labels, right-to-left layout (every x is mirrored in `draw`), taller Nastaleeq leading.
        let rtl = invoice.lang.as_deref() == Some("ur");
        let t = |en: &'static str, ur: &'static str| if rtl { ur } else { en };
        let lead = if rtl { 10.0 } else { 4.0 };

        // A lucky-draw slip is its own short slip, printed after the complete invoice.
        if invoice.lucky_draw {
            return Ok(self.lucky_draw_slip(invoice, w, rtl, lead, render, pixmap_opt));
        }

        // 1. Optional Logo
        if let Some(ref logo_b64) = invoice.logo_base64 {
            if let Ok(logo_bytes) = STANDARD.decode(logo_b64.trim()) {
                if let Ok(dyn_img) = image::load_from_memory(&logo_bytes).map(Self::trim_logo_padding) {
                    let (img_w, img_h) = dyn_img.dimensions();
                    if img_w > 0 && img_h > 0 {
                        let base_logo_w = if is_compact { 250.0 } else { 350.0 };
                        let max_logo_w = (base_logo_w * logo_scale).min(w - (left_margin * 2.0));
                        let max_logo_h = 125.0 * logo_scale;
                        let scale = (max_logo_w / img_w as f32)
                            .min(max_logo_h / img_h as f32)
                            .min(1.25 * logo_scale);
                        let target_w = (img_w as f32 * scale).round();
                        let target_h = (img_h as f32 * scale).round();

                        if render {
                            if let Some(ref mut pm) = pixmap_opt {
                                let resized = dyn_img.resize_exact(
                                    target_w as u32,
                                    target_h as u32,
                                    image::imageops::FilterType::Lanczos3,
                                );
                                let rgba = resized.to_rgba8();
                                let logo_pm = PixmapRef::from_bytes(&rgba, target_w as u32, target_h as u32);
                                if let Some(l_pm) = logo_pm {
                                    let dest_x = center_x - (target_w / 2.0);
                                    let mut paint = PixmapPaint::default();
                                    paint.quality = FilterQuality::Bilinear;
                                    pm.draw_pixmap(
                                        dest_x as i32,
                                        y as i32,
                                        l_pm,
                                        &paint,
                                        Transform::identity(),
                                        None,
                                    );
                                }
                            }
                        }
                        y += target_h + 2.0;
                    }
                }
            }
        }

        // 2. Business Name & Info
        if render {
            if let Some(ref mut pm) = pixmap_opt {
                self.draw(pm, rtl, w, &invoice.business_name, center_x, y + font_title, font_title, true, TextAlign::Center);
            }
        }
        y += font_title + 8.0;

        if let Some(ref addr) = invoice.business_address {
            if !addr.trim().is_empty() {
                let lines = self.shaper.wrap_text(addr, w - (left_margin * 2.0), font_business_info, false);
                for line in lines {
                    if render {
                        if let Some(ref mut pm) = pixmap_opt {
                            self.draw(pm, rtl, w, &line, center_x, y + font_business_info, font_business_info, false, TextAlign::Center);
                        }
                    }
                    y += font_business_info + lead;
                }
            }
        }

        if let Some(ref phone) = invoice.business_phone {
            if !phone.trim().is_empty() {
                let label = t("Tel:", "فون:");
                if render {
                    if let Some(ref mut pm) = pixmap_opt {
                        self.draw_pair(pm, rtl, w, label, phone, center_x, y + font_business_info, font_business_info, false, TextAlign::Center);
                    }
                }
                y += font_business_info + lead;
            }
        }

        // NTN & STRN
        let mut tax_ids = Vec::new();
        if let Some(ref ntn) = invoice.business_ntn {
            if !ntn.trim().is_empty() {
                tax_ids.push(format!("NTN: {}", ntn));
            }
        }
        if let Some(ref strn) = invoice.business_strn {
            if !strn.trim().is_empty() {
                tax_ids.push(format!("STRN: {}", strn));
            }
        }
        if !tax_ids.is_empty() {
            let text = tax_ids.join(" | ");
            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    self.draw(pm, rtl, w, &text, center_x, y + font_small, font_small, false, TextAlign::Center);
                }
            }
            y += font_small + lead;
        }

        y += 4.0;
        self.draw_divider(left_margin, right_margin, y, 2.0, render, pixmap_opt);
        y += 8.0;

        // 3. Invoice Title Banner
        let is_dup = invoice.is_duplicate || invoice.title.to_uppercase().contains("DUPLICATE");
        if render {
            if let Some(ref mut pm) = pixmap_opt {
                self.draw(pm, rtl, w, &invoice.title, center_x, y + font_header, font_header, true, TextAlign::Center);
            }
        }
        y += font_header + 4.0;

        if is_dup {
            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    self.draw(pm, rtl, w, t("*** DUPLICATE ***", "*** ڈپلیکیٹ ***"), center_x, y + font_body, font_body, true, TextAlign::Center);
                }
            }
            y += font_body + lead;
        }
        y += 4.0;

        // 4. Meta Information (Invoice #, Date, Cashier, Customer)
        let inv_label = t("Invoice #:", "بل نمبر:");
        if render {
            if let Some(ref mut pm) = pixmap_opt {
                self.draw_pair(pm, rtl, w, inv_label, &invoice.invoice_no, left_margin, y + font_body, font_body, true, TextAlign::Left);
                self.draw(pm, rtl, w, &invoice.date_time, right_margin, y + font_body, font_body, false, TextAlign::Right);
            }
        }
        y += font_body + lead;

        if let Some(ref cashier) = invoice.cashier {
            if !cashier.trim().is_empty() {
                let cashier_label = t("Cashier:", "کیشیئر:");
                if render {
                    if let Some(ref mut pm) = pixmap_opt {
                        self.draw_pair(pm, rtl, w, cashier_label, cashier, left_margin, y + font_small, font_small, false, TextAlign::Left);
                    }
                }
                y += font_small + lead;
            }
        }

        if let Some(ref cust) = invoice.customer_name {
            if !cust.trim().is_empty() {
                let mut cust_str = cust.clone();
                if let Some(ref phone) = invoice.customer_phone {
                    if !phone.trim().is_empty() {
                        cust_str.push_str(&format!(" ({})", phone));
                    }
                }
                if render {
                    if let Some(ref mut pm) = pixmap_opt {
                        self.draw_pair(pm, rtl, w, t("Customer:", "گاہک:"), &cust_str, left_margin, y + font_body, font_body, false, TextAlign::Left);
                    }
                }
                y += font_body + lead;
            }
        }

        y += 4.0;
        self.draw_divider(left_margin, right_margin, y, 1.0, render, pixmap_opt);
        y += 6.0;

        // 5. Items Table Header
        // Sale and purchase bills always print Disc ("—" on lines without one); other slips only when a line has a discount.
        let has_discount = invoice.show_discount || invoice.items.iter().any(|i| i.discount > 0.0);
        let col_qty_w = if is_compact { if has_discount { 34.0 } else { 38.0 } } else { 52.0 };
        let col_rate_w = if is_compact { if has_discount { 66.0 } else { 72.0 } } else { 95.0 };
        let col_disc_w = if has_discount { if is_compact { 52.0 } else { 75.0 } } else { 0.0 };
        let col_tot_w = if is_compact { if has_discount { 74.0 } else { 78.0 } } else { 105.0 };
        let col_name_w = (right_margin - left_margin) - col_qty_w - col_rate_w - col_disc_w - col_tot_w;

        let col_qty_x = left_margin;
        let col_name_x = col_qty_x + col_qty_w;
        let col_rate_x = col_name_x + col_name_w;
        let col_disc_x = col_rate_x + col_rate_w;
        let col_tot_x = right_margin;

        if render {
            if let Some(ref mut pm) = pixmap_opt {
                self.draw(pm, rtl, w, t("Qty", "تعداد"), col_qty_x, y + font_items_table, font_items_table, true, TextAlign::Left);
                self.draw(pm, rtl, w, t("Item", "نام"), col_name_x, y + font_items_table, font_items_table, true, TextAlign::Left);
                self.draw(pm, rtl, w, t("Rate", "ریٹ"), col_rate_x + col_rate_w - 4.0, y + font_items_table, font_items_table, true, TextAlign::Right);
                if has_discount {
                    self.draw(pm, rtl, w, t("Disc", "رعایت"), col_disc_x + col_disc_w - 4.0, y + font_items_table, font_items_table, true, TextAlign::Right);
                }
                self.draw(pm, rtl, w, t("Total", "رقم"), col_tot_x, y + font_items_table, font_items_table, true, TextAlign::Right);
            }
        }
        y += font_items_table + lead;
        self.draw_divider(left_margin, right_margin, y, 1.0, render, pixmap_opt);
        y += 6.0;

        // 6. Item Rows
        for item in &invoice.items {
            let name_lines = self.shaper.wrap_text(&item.name, col_name_w - 6.0, font_items_table, false);
            let lines_count = name_lines.len().max(1);

            let qty_str = if item.qty.fract() == 0.0 {
                format!("{:.0}", item.qty)
            } else {
                format!("{:.2}", item.qty)
            };
            let rate_str = format!("{:.2}", item.price);
            let disc_str = if item.discount > 0.0 { format!("{:.2}", item.discount) } else { "—".to_string() };
            let tot_str = format!("{:.2}", item.total);

            let row_h = (lines_count as f32) * (font_items_table + lead);

            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    // Qty
                    self.draw(pm, rtl, w, &qty_str, col_qty_x, y + font_items_table, font_items_table, false, TextAlign::Left);

                    // Name lines
                    for (l_idx, line) in name_lines.iter().enumerate() {
                        let line_y = y + font_items_table + (l_idx as f32 * (font_items_table + lead));
                        let is_urdu = TextShaper::is_urdu_or_arabic(line);
                        // If Urdu, align right in column or left? Standard is left or right based on script
                        let right_in_col = is_urdu && !rtl;
                        let name_align = if right_in_col { TextAlign::Right } else { TextAlign::Left };
                        let name_x = if right_in_col { col_name_x + col_name_w - 6.0 } else { col_name_x };
                        self.draw(pm, rtl, w, line, name_x, line_y, font_items_table, false, name_align);
                    }

                    // Rate
                    self.draw(pm, rtl, w, &rate_str, col_rate_x + col_rate_w - 4.0, y + font_items_table, font_items_table, false, TextAlign::Right);

                    // Disc
                    if has_discount {
                        self.draw(pm, rtl, w, &disc_str, col_disc_x + col_disc_w - 4.0, y + font_items_table, font_items_table, false, TextAlign::Right);
                    }

                    // Total
                    self.draw(pm, rtl, w, &tot_str, col_tot_x, y + font_items_table, font_items_table, false, TextAlign::Right);
                }
            }

            y += row_h + 2.0;
        }

        y += 2.0;
        self.draw_divider(left_margin, right_margin, y, 1.0, render, pixmap_opt);
        y += 6.0;

        // 6. Split / Combined Payment Breakdown (Left) & Totals Block (Right)
        let printable_w = right_margin - left_margin;
        let totals_label_x = if is_compact {
            left_margin + printable_w * 0.44
        } else {
            left_margin + printable_w * 0.48
        };

        let section_top_y = y;
        let tot_div = if rtl { (w - right_margin, w - totals_label_x) } else { (totals_label_x, right_margin) };

        // LEFT COLUMN: Payment Breakdown
        let mut pay_y = section_top_y;
        if !invoice.payments.is_empty() {
            let pay_left_x = left_margin;
            let pay_right_x = totals_label_x - 8.0;

            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    self.draw(pm, rtl, w, t("Payment Breakdown:", "ادائیگی کی تفصیل:"), pay_left_x, pay_y + font_body, font_body, true, TextAlign::Left);
                }
            }
            pay_y += font_body + lead;

            for p in &invoice.payments {
                if p.amount <= 0.0 && invoice.payments.len() > 1 {
                    continue;
                }
                if render {
                    if let Some(ref mut pm) = pixmap_opt {
                        let is_urdu = TextShaper::is_urdu_or_arabic(&p.name);
                        let p_name = if is_urdu { p.name.clone() } else { p.name.clone() };
                        self.draw(pm, rtl, w, &p_name, pay_left_x, pay_y + font_small, font_small, false, TextAlign::Left);
                        self.draw(pm, rtl, w, &format!("Rs. {:.2}", p.amount), pay_right_x, pay_y + font_small, font_small, false, TextAlign::Right);
                    }
                }
                pay_y += font_small + 3.0;
            }
        }

        // RIGHT COLUMN: Subtotal, Discount, Tax, Grand Total, Paid Amount, Change / Return
        let mut tot_y = section_top_y;

        // Subtotal
        if render {
            if let Some(ref mut pm) = pixmap_opt {
                self.draw(pm, rtl, w, t("Subtotal:", "ذیلی کل:"), totals_label_x, tot_y + font_body, font_body, false, TextAlign::Left);
                self.draw(pm, rtl, w, &format!("Rs. {:.2}", invoice.subtotal), right_margin, tot_y + font_body, font_body, false, TextAlign::Right);
            }
        }
        tot_y += font_body + lead;

        // Discount
        if invoice.discount_amount > 0.0 {
            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    self.draw(pm, rtl, w, t("Discount:", "رعایت:"), totals_label_x, tot_y + font_body, font_body, false, TextAlign::Left);
                    self.draw(pm, rtl, w, &format!("-Rs. {:.2}", invoice.discount_amount), right_margin, tot_y + font_body, font_body, false, TextAlign::Right);
                }
            }
            tot_y += font_body + lead;
        }

        // Tax
        if invoice.tax_amount > 0.0 {
            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    self.draw(pm, rtl, w, t("Tax:", "ٹیکس:"), totals_label_x, tot_y + font_body, font_body, false, TextAlign::Left);
                    self.draw(pm, rtl, w, &format!("Rs. {:.2}", invoice.tax_amount), right_margin, tot_y + font_body, font_body, false, TextAlign::Right);
                }
            }
            tot_y += font_body + lead;
        }

        self.draw_divider(tot_div.0, tot_div.1, tot_y, 1.5, render, pixmap_opt);
        tot_y += 6.0;

        // Grand Total (Emphasized, Bold, Larger)
        if render {
            if let Some(ref mut pm) = pixmap_opt {
                self.draw(pm, rtl, w, t("TOTAL:", "کل رقم:"), totals_label_x, tot_y + font_large, font_large, true, TextAlign::Left);
                self.draw(pm, rtl, w, &format!("Rs. {:.2}", invoice.grand_total), right_margin, tot_y + font_large, font_large, true, TextAlign::Right);
            }
        }
        tot_y += font_large + 6.0;

        self.draw_divider(tot_div.0, tot_div.1, tot_y, 1.5, render, pixmap_opt);
        tot_y += 6.0;

        // Paid & Change
        if invoice.paid_amount > 0.0 {
            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    self.draw(pm, rtl, w, t("Paid Amount:", "ادا شدہ رقم:"), totals_label_x, tot_y + font_body, font_body, false, TextAlign::Left);
                    self.draw(pm, rtl, w, &format!("Rs. {:.2}", invoice.paid_amount), right_margin, tot_y + font_body, font_body, false, TextAlign::Right);
                }
            }
            tot_y += font_body + lead;

            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    self.draw(pm, rtl, w, t("Change / Return:", "بقایا واپسی:"), totals_label_x, tot_y + font_body, font_body, false, TextAlign::Left);
                    self.draw(pm, rtl, w, &format!("Rs. {:.2}", invoice.change_amount), right_margin, tot_y + font_body, font_body, false, TextAlign::Right);
                }
            }
            tot_y += font_body + lead;
        }

        y = pay_y.max(tot_y);

        // 8. Customer Balance
        if invoice.customer_previous_balance.is_some() || invoice.customer_new_balance.is_some() {
            y += 4.0;
            self.draw_divider(left_margin, right_margin, y, 1.0, render, pixmap_opt);
            y += 6.0;

            if let Some(prev) = invoice.customer_previous_balance {
                if render {
                    if let Some(ref mut pm) = pixmap_opt {
                        self.draw(pm, rtl, w, t("Previous Balance:", "سابقہ بقایا:"), left_margin, y + font_body, font_body, false, TextAlign::Left);
                        self.draw(pm, rtl, w, &format!("Rs. {:.2}", prev), right_margin, y + font_body, font_body, false, TextAlign::Right);
                    }
                }
                y += font_body + lead;
            }

            if let Some(new_b) = invoice.customer_new_balance {
                if render {
                    if let Some(ref mut pm) = pixmap_opt {
                        self.draw(pm, rtl, w, t("Current Balance:", "موجودہ بقایا:"), left_margin, y + font_body, font_body, true, TextAlign::Left);
                        self.draw(pm, rtl, w, &format!("Rs. {:.2}", new_b), right_margin, y + font_body, font_body, true, TextAlign::Right);
                    }
                }
                y += font_body + lead;
            }
        }

        // 8b. Invoice ID barcode (Code 128-B, short height) — only the trailing id of "INV-xxxxxxxx-xxxx"
        let invoice_id = invoice.invoice_no.trim().rsplit('-').next().unwrap_or("").trim();
        if let Some(modules) = Self::code128b_modules(invoice_id) {
            let quiet = 10usize; // quiet-zone modules on each side
            let total_modules = modules.len() + quiet * 2;
            let module_w = ((right_margin - left_margin) / total_modules as f32).floor().clamp(1.0, 3.0);
            let bar_h = if is_compact { 36.0 } else { 44.0 };
            let start_x = (center_x - (modules.len() as f32 * module_w) / 2.0).round();

            y += 8.0;
            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    let mut paint = Paint::default();
                    paint.set_color_rgba8(0, 0, 0, 255);
                    paint.anti_alias = false;
                    for (i, &dark) in modules.iter().enumerate() {
                        if dark {
                            let rx = start_x + i as f32 * module_w;
                            if let Some(rect) = Rect::from_xywh(rx, y, module_w, bar_h) {
                                pm.fill_rect(rect, &paint, Transform::identity(), None);
                            }
                        }
                    }
                }
            }
            y += bar_h + 4.0;
        }

        // 9. FBR Invoice ID banner & QR Code + FBR Logo horizontal row
        let qr_string = invoice.fbr_invoice_id.as_deref().or(invoice.qr_data.as_deref());
        if let Some(qr_content) = qr_string {
            if !qr_content.trim().is_empty() {
                y += 6.0;
                self.draw_divider(left_margin, right_margin, y, 1.0, render, pixmap_opt);
                y += 10.0;

                if let Some(ref fbr_id) = invoice.fbr_invoice_id {
                    let fbr_label = t("FBR Invoice #:", "ایف بی آر انوائس نمبر:");
                    if render {
                        if let Some(ref mut pm) = pixmap_opt {
                            self.draw_pair(pm, rtl, w, fbr_label, fbr_id, center_x, y + font_body, font_body, true, TextAlign::Center);
                        }
                    }
                    y += font_body + 10.0;
                }

                // Prepare FBR logo
                let fbr_logo_b64 = invoice.fbr_logo_base64.as_deref().unwrap_or(DEFAULT_FBR_LOGO_BASE64);
                let fbr_img_opt = STANDARD.decode(fbr_logo_b64.trim()).ok()
                    .and_then(|bytes| image::load_from_memory(&bytes).ok());

                let box_size = if is_compact { 85.0 } else { 110.0 };
                let gap = if is_compact { 16.0 } else { 24.0 };

                let qr_res = QrCode::with_version(qr_content.as_bytes(), Version::Normal(2), EcLevel::M)
                    .or_else(|_| QrCode::new(qr_content.as_bytes()));

                if let Ok(qr) = qr_res {
                    let qr_modules = qr.width();
                    let module_size = (box_size / qr_modules as f32).floor().max(2.0);
                    let qr_w = qr_modules as f32 * module_size;

                    if let Some(ref fbr_img) = fbr_img_opt {
                        let (img_w, img_h) = fbr_img.dimensions();
                        let scale = (box_size / img_w as f32).min(box_size / img_h as f32).min(1.0);
                        let logo_w = (img_w as f32 * scale).round();
                        let logo_h = (img_h as f32 * scale).round();

                        let total_row_w = logo_w + gap + qr_w;
                        let start_x = center_x - (total_row_w / 2.0);
                        let row_h = box_size.max(logo_h).max(qr_w);

                        if render {
                            if let Some(ref mut pm) = pixmap_opt {
                                // Draw FBR Logo (left)
                                let resized = fbr_img.resize_exact(
                                    logo_w as u32,
                                    logo_h as u32,
                                    image::imageops::FilterType::Lanczos3,
                                );
                                let rgba = resized.to_rgba8();
                                if let Some(logo_pm) = PixmapRef::from_bytes(&rgba, logo_w as u32, logo_h as u32) {
                                    let mut paint = PixmapPaint::default();
                                    paint.quality = FilterQuality::Bilinear;
                                    let logo_y = y + ((row_h - logo_h) / 2.0);
                                    pm.draw_pixmap(
                                        start_x as i32,
                                        logo_y as i32,
                                        logo_pm,
                                        &paint,
                                        Transform::identity(),
                                        None,
                                    );
                                }

                                // Draw QR Code (right)
                                let qr_start_x = start_x + logo_w + gap;
                                let qr_start_y = y + ((row_h - qr_w) / 2.0);
                                let mut paint = Paint::default();
                                paint.set_color_rgba8(0, 0, 0, 255);
                                paint.anti_alias = false;

                                for qy in 0..qr_modules {
                                    for qx in 0..qr_modules {
                                        if qr[(qx, qy)] == qrcode::Color::Dark {
                                            let rx = qr_start_x + (qx as f32 * module_size);
                                            let ry = qr_start_y + (qy as f32 * module_size);
                                            if let Some(rect) = Rect::from_xywh(rx, ry, module_size, module_size) {
                                                pm.fill_rect(rect, &paint, Transform::identity(), None);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        y += row_h + 10.0;
                    } else {
                        // Fallback: QR code centered alone
                        let qr_start_x = center_x - (qr_w / 2.0);
                        if render {
                            if let Some(ref mut pm) = pixmap_opt {
                                let mut paint = Paint::default();
                                paint.set_color_rgba8(0, 0, 0, 255);
                                paint.anti_alias = false;

                                for qy in 0..qr_modules {
                                    for qx in 0..qr_modules {
                                        if qr[(qx, qy)] == qrcode::Color::Dark {
                                            let rx = qr_start_x + (qx as f32 * module_size);
                                            let ry = y + (qy as f32 * module_size);
                                            if let Some(rect) = Rect::from_xywh(rx, ry, module_size, module_size) {
                                                pm.fill_rect(rect, &paint, Transform::identity(), None);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        y += qr_w + 10.0;
                    }
                }
            }
        }

        // 9b. Shop QR codes (payment, social media): side by side, caption under each.
        let shop_qrs: Vec<_> = invoice.extra_qrs.iter().filter(|q| !q.data.trim().is_empty()).take(3).collect();
        if !shop_qrs.is_empty() {
            y += 6.0;
            self.draw_divider(left_margin, right_margin, y, 1.0, render, pixmap_opt);
            y += 10.0;
            let cols = shop_qrs.len();
            let cell_w = (right_margin - left_margin) / cols as f32;
            let max_qr = if is_compact { 120.0 } else { 150.0 };
            let target = (cell_w - 12.0).min(max_qr);
            let codes: Vec<_> = shop_qrs.iter()
                .map(|q| QrCode::with_error_correction_level(q.data.trim().as_bytes(), EcLevel::M).ok())
                .collect();
            let size_of = |c: &QrCode| { let m = c.width(); m as f32 * (target / m as f32).floor().max(2.0) };
            // Captions share one line under the tallest code.
            let tallest = codes.iter().flatten().map(size_of).fold(0.0_f32, f32::max);
            let mut row_h: f32 = 0.0;
            for (i, (q, code)) in shop_qrs.iter().zip(&codes).enumerate() {
                let Some(code) = code else { continue };
                let modules = code.width();
                let qr_w = size_of(code);
                let module = qr_w / modules as f32;
                // Columns run left to right on paper; a QR code is never mirrored, even on Urdu invoices.
                let cell_center = left_margin + cell_w * (i as f32 + 0.5);
                let qx0 = cell_center - qr_w / 2.0;
                if render {
                    if let Some(ref mut pm) = pixmap_opt {
                        let mut paint = Paint::default();
                        paint.set_color_rgba8(0, 0, 0, 255);
                        paint.anti_alias = false;
                        for my in 0..modules {
                            for mx in 0..modules {
                                if code[(mx, my)] == qrcode::Color::Dark {
                                    if let Some(rect) = Rect::from_xywh(qx0 + mx as f32 * module, y + my as f32 * module, module, module) {
                                        pm.fill_rect(rect, &paint, Transform::identity(), None);
                                    }
                                }
                            }
                        }
                    }
                }
                let mut cap_y = y + tallest + 4.0;
                if !q.label.trim().is_empty() {
                    // draw() mirrors x on RTL invoices, so pass the mirrored centre to land under this code.
                    let cap_x = if rtl { w - cell_center } else { cell_center };
                    for line in self.shaper.wrap_text(q.label.trim(), cell_w - 8.0, font_small, true) {
                        if render {
                            if let Some(ref mut pm) = pixmap_opt {
                                self.draw(pm, rtl, w, &line, cap_x, cap_y + font_small, font_small, true, TextAlign::Center);
                            }
                        }
                        cap_y += font_small + lead;
                    }
                }
                row_h = row_h.max(cap_y - y);
            }
            y += row_h + 4.0;
        }

        // 10. Notes / Footer Message
        y += 4.0;
        self.draw_divider(left_margin, right_margin, y, 1.0, render, pixmap_opt);
        y += 8.0;

        // English note, then Urdu note (Nastaleeq needs a slightly larger size and more leading)
        let font_urdu_note = font_body + 2.0;
        let footer_notes = [
            (invoice.notes.as_deref(), font_body, 4.0),
            (invoice.notes_urdu.as_deref(), font_urdu_note, 10.0),
        ];
        for (note_opt, size, leading) in footer_notes {
            let Some(note) = note_opt else { continue };
            if note.trim().is_empty() {
                continue;
            }
            // Keep the user's own line breaks; only wrap lines too wide for the paper.
            for input_line in note.trim().lines() {
                if input_line.trim().is_empty() {
                    y += size + leading;
                    continue;
                }
                for n_line in self.shaper.wrap_text(input_line, w - (left_margin * 2.0), size, false) {
                    if render {
                        if let Some(ref mut pm) = pixmap_opt {
                            self.draw(pm, rtl, w, &n_line, center_x, y + size, size, false, TextAlign::Center);
                        }
                    }
                    y += size + leading;
                }
            }
        }

        // Standard thank you note
        let thank_you_en = t("Thank you for your visit!", "تشریف آوری کا شکریہ!");

        if render {
            if let Some(ref mut pm) = pixmap_opt {
                self.draw(pm, rtl, w, thank_you_en, center_x, y + font_body, font_body, true, TextAlign::Center);
            }
        }
        y += font_body + 10.0;

        // 11. Software branding footer (20pt)
        let font_powered = if is_compact { 18.0 } else { 20.0 };
        let powered_by = "Powered by aazify 03007395147  aazify.com";
        let powered_lines = self.shaper.wrap_text(powered_by, w - (left_margin * 2.0), font_powered, true);
        for p_line in powered_lines {
            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    self.draw(pm, rtl, w, &p_line, center_x, y + font_powered, font_powered, true, TextAlign::Center);
                }
            }
            y += font_powered + 6.0;
        }
        y += 10.0;

        Ok(y)
    }

    /// Lucky-draw slip for the box: store, banner, entry number, the bill, the coupon
    /// and the customer's details (blank lines to fill in for a walk-in). Returns its height.
    fn lucky_draw_slip(
        &self,
        invoice: &ThermalInvoice,
        w: f32,
        rtl: bool,
        lead: f32,
        render: bool,
        pixmap_opt: &mut Option<&mut Pixmap>,
    ) -> f32 {
        let is_compact = w <= 384.0;
        let font_title = if is_compact { 26.0 } else { 32.0 };
        let font_banner = if is_compact { 24.0 } else { 30.0 };
        let font_body = if is_compact { 18.0 } else { 22.0 };
        let margin = if is_compact { 8.0 } else { 12.0 };
        let center_x = w / 2.0;
        let t = |en: &'static str, ur: &'static str| if rtl { ur } else { en };
        let filled = |v: &Option<String>| v.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(String::from);
        let blank = "____________________".to_string();

        let mut y = 4.0;
        let text = |y: &mut f32, s: &str, size: f32, bold: bool, pm: &mut Option<&mut Pixmap>| {
            if render {
                if let Some(ref mut p) = pm {
                    self.draw(p, rtl, w, s, center_x, *y + size, size, bold, TextAlign::Center);
                }
            }
            *y += size + lead;
        };

        text(&mut y, &invoice.business_name, font_title, true, pixmap_opt);
        y += 2.0;
        self.draw_divider(margin, w - margin, y, 2.0, render, pixmap_opt);
        y += 8.0;
        text(&mut y, t("*** LUCKY DRAW ***", "*** لکی ڈرا ***"), font_banner, true, pixmap_opt);
        if let Some(entry) = filled(&invoice.lucky_draw_entry) {
            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    self.draw_pair(pm, rtl, w, t("Entry", "انٹری"), &entry, center_x, y + font_body, font_body, true, TextAlign::Center);
                }
            }
            y += font_body + lead;
        }
        y += 4.0;
        self.draw_divider(margin, w - margin, y, 1.0, render, pixmap_opt);
        y += 8.0;

        let mut rows: Vec<(&str, String)> = vec![
            (t("Invoice #:", "بل نمبر:"), invoice.invoice_no.clone()),
            (t("Date:", "تاریخ:"), invoice.date_time.clone()),
            (t("Bill:", "بل:"), format!("Rs. {:.2}", invoice.grand_total)),
        ];
        if let Some(code) = filled(&invoice.coupon_code) {
            rows.push((t("Coupon:", "کوپن:"), code));
        }
        if let Some(prize) = filled(&invoice.coupon_prize) {
            rows.push((t("Prize:", "انعام:"), prize));
        }
        if invoice.coupon_discount > 0.0 {
            rows.push((t("Coupon discount:", "کوپن رعایت:"), format!("Rs. {:.2}", invoice.coupon_discount)));
        }
        rows.push((t("Customer:", "گاہک:"), filled(&invoice.customer_name).unwrap_or_else(|| blank.clone())));
        rows.push((t("Phone:", "فون:"), filled(&invoice.customer_phone).unwrap_or_else(|| blank.clone())));
        rows.push((t("Address:", "پتہ:"), filled(&invoice.customer_address).unwrap_or_else(|| blank.clone())));

        for (label, value) in rows {
            if render {
                if let Some(ref mut pm) = pixmap_opt {
                    self.draw_pair(pm, rtl, w, label, &value, margin, y + font_body, font_body, false, TextAlign::Left);
                }
            }
            y += font_body + lead + 4.0;
        }

        y += 6.0;
        self.draw_divider(margin, w - margin, y, 1.0, render, pixmap_opt);
        y + 14.0
    }

    /// Draws text, mirrored horizontally on right-to-left (Urdu) invoices.
    #[allow(clippy::too_many_arguments)]
    fn draw(&self, pm: &mut Pixmap, rtl: bool, w: f32, text: &str, x: f32, y: f32, size: f32, bold: bool, align: TextAlign) {
        let (x, align) = if !rtl {
            (x, align)
        } else {
            let flipped = match align {
                TextAlign::Left => TextAlign::Right,
                TextAlign::Right => TextAlign::Left,
                TextAlign::Center => TextAlign::Center,
            };
            (w - x, flipped)
        };
        self.shaper.draw_text(pm, text, x, y, size, bold, align);
    }

    /// Draws "label value". On RTL invoices the Urdu label and the value are shaped
    /// separately (label on the right): mixing them in one bidi run reorders values like "0300-1234567".
    #[allow(clippy::too_many_arguments)]
    fn draw_pair(&self, pm: &mut Pixmap, rtl: bool, w: f32, label: &str, value: &str, x: f32, y: f32, size: f32, bold: bool, align: TextAlign) {
        if !rtl {
            return self.shaper.draw_text(pm, &format!("{} {}", label, value), x, y, size, bold, align);
        }
        let lw = self.shaper.measure_line(label, size, bold);
        let gap = size * 0.3;
        let total = lw + gap + self.shaper.measure_line(value, size, bold);
        let px = w - x;
        let right = match align {
            TextAlign::Left => px, // logical left edge mirrors to the physical right edge
            TextAlign::Right => px + total,
            TextAlign::Center => px + total / 2.0,
        };
        self.shaper.draw_text(pm, label, right, y, size, bold, TextAlign::Right);
        self.shaper.draw_text(pm, value, right - lw - gap, y, size, bold, TextAlign::Right);
    }

    /// Crops fully transparent / near-white borders so the logo sits tight against the business name.
    fn trim_logo_padding(img: image::DynamicImage) -> image::DynamicImage {
        let rgba = img.to_rgba8();
        let (w, h) = rgba.dimensions();
        let (mut min_x, mut min_y, mut max_x, mut max_y) = (w, h, 0u32, 0u32);
        for (x, y, p) in rgba.enumerate_pixels() {
            let [r, g, b, a] = p.0;
            let is_blank = a < 32 || (r > 240 && g > 240 && b > 240);
            if !is_blank {
                min_x = min_x.min(x);
                min_y = min_y.min(y);
                max_x = max_x.max(x);
                max_y = max_y.max(y);
            }
        }
        if min_x > max_x || min_y > max_y {
            return img;
        }
        img.crop_imm(min_x, min_y, max_x - min_x + 1, max_y - min_y + 1)
    }

    /// Encodes `data` as Code 128 (set B) and returns one bool per module (true = bar).
    /// Returns None for empty input or characters outside printable ASCII.
    fn code128b_modules(data: &str) -> Option<Vec<bool>> {
        const PATTERNS: [&str; 107] = [
            "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
            "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
            "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
            "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
            "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
            "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
            "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
            "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
            "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
            "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
            "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
        ];
        const START_B: usize = 104;
        const STOP: usize = 106;

        if data.is_empty() || !data.bytes().all(|b| (32..=126).contains(&b)) {
            return None;
        }

        let mut codes = vec![START_B];
        let mut checksum = START_B;
        for (i, b) in data.bytes().enumerate() {
            let v = (b - 32) as usize;
            checksum += v * (i + 1);
            codes.push(v);
        }
        codes.push(checksum % 103);
        codes.push(STOP);

        let mut modules = Vec::new();
        for code in codes {
            for (i, wch) in PATTERNS[code].bytes().enumerate() {
                let dark = i % 2 == 0;
                for _ in 0..(wch - b'0') {
                    modules.push(dark);
                }
            }
        }
        Some(modules)
    }

    fn draw_divider(
        &self,
        x1: f32,
        x2: f32,
        y: f32,
        thickness: f32,
        render: bool,
        pixmap_opt: &mut Option<&mut Pixmap>,
    ) {
        if !render {
            return;
        }
        if let Some(ref mut pm) = pixmap_opt {
            let mut paint = Paint::default();
            paint.set_color_rgba8(0, 0, 0, 255);
            paint.anti_alias = false;
            if let Some(rect) = Rect::from_xywh(x1, y, x2 - x1, thickness) {
                pm.fill_rect(rect, &paint, Transform::identity(), None);
            }
        }
    }
}
