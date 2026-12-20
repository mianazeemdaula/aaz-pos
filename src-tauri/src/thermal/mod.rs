pub mod models;
pub mod shaper;
pub mod renderer;
pub mod encoder;
pub mod transport;

use base64::{engine::general_purpose::STANDARD, Engine as _};
pub use models::{ThermalInvoice, ThermalItem, ThermalPayment, ThermalPrinterConfig};
pub use renderer::ThermalRenderer;
pub use encoder::EscPosEncoder;
pub use transport::ThermalTransport;

/// Complete pipeline:
/// Invoice JSON -> Skia & HarfBuzz (Urdu Font) -> 203 DPI Raster -> 1-bit ESC/POS -> USB/LAN
pub fn print_invoice(invoice: ThermalInvoice, config: ThermalPrinterConfig) -> Result<String, String> {
    let renderer = ThermalRenderer::new()?;
    let pixmap = renderer.render(&invoice, &config)?;
    let escpos_bytes = EscPosEncoder::encode_pixmap(&pixmap, &config);
    ThermalTransport::send(&config, &escpos_bytes)
}

/// Open the cash drawer attached to the receipt printer, without printing.
/// Uses the same connection (USB spooler / shared / LAN) as receipts.
pub fn open_cash_drawer(config: &ThermalPrinterConfig) -> Result<String, String> {
    let job = EscPosEncoder::drawer_kick_job(config);
    ThermalTransport::send(config, &job)
}

/// Render preview as base64 encoded PNG
pub fn render_preview_base64(invoice: ThermalInvoice, config: ThermalPrinterConfig) -> Result<String, String> {
    let renderer = ThermalRenderer::new()?;
    let pixmap = renderer.render(&invoice, &config)?;
    let png_bytes = pixmap.encode_png()
        .map_err(|e| format!("Failed to encode PNG: {:?}", e))?;
    Ok(STANDARD.encode(&png_bytes))
}

/// Send a test print slip
pub fn print_test_slip(config: ThermalPrinterConfig) -> Result<String, String> {
    print_invoice(test_slip_invoice(), config)
}

fn test_slip_invoice() -> ThermalInvoice {
    ThermalInvoice {
        business_name: "AAZIFY POS TEST".to_string(),
        business_address: Some("Thermal Printer Diagnostics".to_string()),
        business_phone: Some("042-1234567".to_string()),
        business_ntn: Some("1234567-8".to_string()),
        business_strn: None,
        title: "پرنٹر ٹیسٹ سلپ (TEST SLIP)".to_string(),
        invoice_no: "TEST-001".to_string(),
        date_time: chrono::Local::now().format("%d-%m-%Y %H:%M").to_string(),
        cashier: Some("Admin".to_string()),
        customer_name: Some("ٹیسٹ گاہک (Walk-in)".to_string()),
        customer_phone: None,
        customer_previous_balance: None,
        customer_new_balance: None,
        items: vec![
            ThermalItem {
                name: "سیب کالا کولو (Apple Kala Kulu)".to_string(),
                qty: 2.0,
                price: 250.0,
                discount: 0.0,
                total: 500.0,
            },
            ThermalItem {
                name: "دودھ پیکٹ (Milk Pack 1L)".to_string(),
                qty: 1.0,
                price: 280.0,
                discount: 10.0,
                total: 270.0,
            },
        ],
        show_discount: true,
        subtotal: 780.0,
        discount_amount: 10.0,
        tax_amount: 0.0,
        grand_total: 770.0,
        paid_amount: 1000.0,
        change_amount: 230.0,
        payments: vec![
            ThermalPayment {
                name: "Cash".to_string(),
                amount: 1000.0,
            },
        ],
        fbr_invoice_id: Some("1234567890123456".to_string()),
        qr_data: Some("1234567890123456".to_string()),
        notes: Some("This is a test print slip. English and Urdu fonts are working.".to_string()),
        notes_urdu: Some("یہ ایک آزمائشی پرنٹ سلپ ہے۔ تمام نستعلیق اردو اور انگریزی فانٹ درست کام کر رہے ہیں۔".to_string()),
        lang: None,
        coupon_code: None,
        coupon_discount: 0.0,
        coupon_prize: None,
        extra_qrs: vec![],
        lucky_draw: false,
        lucky_draw_entry: None,
        customer_address: None,
        logo_base64: None,
        fbr_logo_base64: None,
        is_duplicate: false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn preview_config(paper: &str) -> ThermalPrinterConfig {
        ThermalPrinterConfig {
            connection_type: "USB".to_string(),
            printer_name: None,
            ip_address: None,
            tcp_port: None,
            paper_size: Some(paper.to_string()),
            cut_paper: None,
            beep: None,
            open_cash_drawer: None,
            feed_lines: None,
            emulation: None,
            logo_scale: None,
        }
    }

    /// Renders sample invoices for every paper size and language.
    /// Set THERMAL_PREVIEW_DIR to also write the PNGs for a visual check.
    #[test]
    fn renders_sample_invoices() {
        let renderer = ThermalRenderer::new().expect("renderer");
        let out = std::env::var("THERMAL_PREVIEW_DIR").ok();
        let no_disc = {
            let mut i = test_slip_invoice();
            for it in &mut i.items { it.total += it.discount; it.discount = 0.0; }
            i.discount_amount = 0.0;
            i.grand_total = i.subtotal;
            i.change_amount = i.paid_amount - i.grand_total;
            i
        };
        let slip = ThermalInvoice { show_discount: false, ..no_disc.clone() };
        let urdu = ThermalInvoice { lang: Some("ur".to_string()), ..test_slip_invoice() };
        for (name, inv) in [("disc", test_slip_invoice()), ("nodisc", no_disc), ("urdu", urdu), ("slip", slip)] {
            for paper in ["Mm80", "Mm58"] {
                let pm = renderer.render(&inv, &preview_config(paper)).expect("render");
                assert_eq!(pm.width(), if paper == "Mm58" { 384 } else { 576 });
                assert!(pm.height() > 200);
                if let Some(dir) = &out {
                    pm.save_png(format!("{dir}/{name}_{paper}.png")).expect("save png");
                }
            }
        }
    }

    #[test]
    #[ignore]
    fn test_direct_star_print() {
        let config = ThermalPrinterConfig {
            connection_type: "USB".to_string(),
            printer_name: Some("Star TSP700II (TSP743II)".to_string()),
            ip_address: None,
            tcp_port: None,
            paper_size: Some("Mm80".to_string()),
            cut_paper: Some(true),
            beep: Some(false),
            open_cash_drawer: Some(false),
            feed_lines: Some(3),
            emulation: Some("star".to_string()),
            logo_scale: None,
        };

        let res = print_test_slip(config);
        println!("Print result: {:?}", res);
        assert!(res.is_ok(), "Print test slip failed: {:?}", res);
    }

    #[test]
    #[ignore]
    fn test_direct_speedx_print() {
        let config = ThermalPrinterConfig {
            connection_type: "USB".to_string(),
            printer_name: Some("POS-SpeedX-80".to_string()),
            ip_address: None,
            tcp_port: None,
            paper_size: Some("Mm80".to_string()),
            cut_paper: Some(true),
            beep: Some(false),
            open_cash_drawer: Some(false),
            feed_lines: Some(3),
            emulation: Some("escpos".to_string()),
            logo_scale: None,
        };

        let res = print_test_slip(config);
        println!("Print result: {:?}", res);
        assert!(res.is_ok(), "Print test slip failed: {:?}", res);
    }
}
