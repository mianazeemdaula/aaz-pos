import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const invoke = vi.fn();
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

import {
  hasPrinterTarget,
  openCashDrawer,
  shouldOpenDrawerForSale,
  toRustConfig,
  type ThermalPrinterConfig,
} from '../thermalPrinter';

const cfg = (over: Partial<ThermalPrinterConfig> = {}): ThermalPrinterConfig => ({
  connectionType: 'USB',
  ipAddress: '',
  printerName: 'POS-80',
  paperSize: 'Mm80',
  businessName: 'Test',
  openCashDrawer: true,
  ...over,
});

describe('print jobs never open the drawer', () => {
  it('forces open_cash_drawer false even when the setting is on', () => {
    expect(toRustConfig(cfg({ openCashDrawer: true })).open_cash_drawer).toBe(false);
    expect(toRustConfig(cfg({ openCashDrawer: false })).open_cash_drawer).toBe(false);
  });
});

describe('shouldOpenDrawerForSale', () => {
  it('opens for a paid sale', () => {
    expect(shouldOpenDrawerForSale(cfg(), [{ amount: 500 }])).toBe(true);
  });

  it('opens for a refund paid out (negative amount)', () => {
    expect(shouldOpenDrawerForSale(cfg(), [{ amount: -300 }])).toBe(true);
  });

  it('opens for split tender', () => {
    expect(shouldOpenDrawerForSale(cfg(), [{ amount: 0 }, { amount: 200 }])).toBe(true);
  });

  it('stays shut for a pure credit sale (nothing paid)', () => {
    expect(shouldOpenDrawerForSale(cfg(), [])).toBe(false);
    expect(shouldOpenDrawerForSale(cfg(), [{ amount: 0 }])).toBe(false);
  });

  it('stays shut when the setting is off', () => {
    expect(shouldOpenDrawerForSale(cfg({ openCashDrawer: false }), [{ amount: 500 }])).toBe(false);
    expect(shouldOpenDrawerForSale(cfg({ openCashDrawer: undefined }), [{ amount: 500 }])).toBe(false);
  });

  it('ignores NaN amounts', () => {
    expect(shouldOpenDrawerForSale(cfg(), [{ amount: NaN }])).toBe(false);
  });
});

describe('hasPrinterTarget', () => {
  it('needs a printer name for USB / shared', () => {
    expect(hasPrinterTarget(cfg({ connectionType: 'USB', printerName: 'POS-80' }))).toBe(true);
    expect(hasPrinterTarget(cfg({ connectionType: 'SHARED', printerName: '  ' }))).toBe(false);
  });
  it('needs an IP for LAN', () => {
    expect(hasPrinterTarget(cfg({ connectionType: 'IP', ipAddress: '192.168.1.50' }))).toBe(true);
    expect(hasPrinterTarget(cfg({ connectionType: 'IP', ipAddress: '', printerName: 'POS-80' }))).toBe(false);
  });
});

describe('openCashDrawer', () => {
  const g = globalThis as unknown as { window?: unknown };
  let saved: unknown;
  beforeEach(() => { saved = g.window; invoke.mockReset(); });
  afterEach(() => { g.window = saved; });

  it('refuses without a configured printer', async () => {
    g.window = { __TAURI_INTERNALS__: {} };
    await expect(openCashDrawer(cfg({ printerName: '' }))).rejects.toThrow(/No receipt printer configured/);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('explains it needs the desktop app when running in a plain browser', async () => {
    g.window = {};
    await expect(openCashDrawer(cfg())).rejects.toThrow(/only available in the desktop app/);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('sends the dedicated drawer command with the printer connection', async () => {
    g.window = { __TAURI_INTERNALS__: {} };
    invoke.mockResolvedValue('Successfully sent 12 bytes');
    await expect(openCashDrawer(cfg({ connectionType: 'IP', ipAddress: '192.168.1.50' }))).resolves.toMatch(/sent/);
    expect(invoke).toHaveBeenCalledTimes(1);
    const [cmd, args] = invoke.mock.calls[0];
    expect(cmd).toBe('open_thermal_cash_drawer');
    expect(args.config).toMatchObject({ connection_type: 'IP', ip_address: '192.168.1.50', tcp_port: 9100 });
  });

  it('wraps printer errors in a readable message', async () => {
    g.window = { __TAURI_INTERNALS__: {} };
    invoke.mockRejectedValue('Failed to connect to printer at 192.168.1.50:9100');
    await expect(openCashDrawer(cfg({ connectionType: 'IP', ipAddress: '192.168.1.50' })))
      .rejects.toThrow('Could not open cash drawer: Failed to connect to printer at 192.168.1.50:9100');
  });
});
