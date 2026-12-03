/** Demo data for local development and E2E tests. All codes are FAKE. */
import { addMember, createGas, type Gas, type GasOptions } from './fake-gas.ts';

export const DEV_TOKENS = {
  admin: 'dev-admin-token-0123456789abcdef0123456789abcdef',
  member: 'dev-member-token-0123456789abcdef0123456789abcdef',
  other: 'dev-other-token-0123456789abcdef0123456789abcdef',
};

function isoInDays(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('sv-SE');
}

export function createSeededGas(opts: GasOptions = {}): Gas {
  const gas = createGas(opts);
  const g = gas.g;
  g.setup_ensureTabs();
  const home = g.groups_create('בית');
  const parents = g.groups_create('הורים');
  addMember(gas, { name: 'Dev Admin', role: 'admin', groups: [home.id], token: DEV_TOKENS.admin });
  addMember(gas, { name: 'Noa', groups: [home.id, parents.id], token: DEV_TOKENS.member });
  addMember(gas, { name: 'Other', groups: [parents.id], token: DEV_TOKENS.other });

  const call = (token: string, action: string, payload: Record<string, unknown>) => {
    const res = gas.post({ token, action, payload });
    if (!res.ok) throw new Error(`seed ${action} failed: ${JSON.stringify(res.error)}`);
    return res.data;
  };
  const admin = (action: string, payload: Record<string, unknown>) => call(DEV_TOKENS.admin, action, payload);

  const type = (name_he: string, name_en: string, balance_url: string, color: string, url_per_voucher = false) =>
    admin('addType', { name_he, name_en, balance_url, color, url_per_voucher }).type.id as string;

  const goodPharm = type('גוד פארם', 'Good Pharm', 'https://multipass.co.il/GetBalance', '#16a34a');
  const chefZone = type('שף זון', 'Chef Zone', 'https://htz.mltp.co.il/Ballance', '#ea580c');
  const allInZone = type('אול אין זון', 'All in Zone', 'https://htz.mltp.co.il/Ballance', '#2563eb');
  const raayonit = type('רעיונית', 'Raayonit', '', '#9333ea');
  const buyme = type('ביימי', 'Buyme', 'https://buyme.co.il', '#db2777', true);

  const voucher = (p: Record<string, unknown>) => admin('addVoucher', { group_id: home.id, ...p }).voucher.id as string;
  voucher({ type_id: goodPharm, code: '1000000000017', balance: 20.5, expiry: '2029-01-01' });
  voucher({ type_id: goodPharm, code: '1000000000024', balance: 1.1, expiry: '2029-01-01' });
  voucher({ type_id: goodPharm, code: '1000000000031', balance: '', expiry: '2029-01-01' });
  voucher({ type_id: goodPharm, code: '1000000000048', balance: 0, expiry: '2029-01-01' });
  voucher({ type_id: raayonit, code: '4400001', balance: 220, expiry: isoInDays(20), notes: 'Demo: expires soon' });
  voucher({ type_id: buyme, code: '9376-0000-0000-0001', balance: 191, expiry: '2030-10-05', link: 'https://buyme.co.il/demo' });
  voucher({ type_id: buyme, code: '9376-0000-0000-0002', balance: 50, expiry: isoInDays(-3) });
  voucher({ type_id: allInZone, code: '1200000000001', balance: 200 });
  const chef = voucher({ type_id: chefZone, code: '120000000-0001', balance: 254 });
  admin('useVoucher', { id: chef, amount: 35, date: isoInDays(-10), note: 'Demo purchase' });
  admin('useVoucher', { id: chef, amount: 12, date: isoInDays(-2) });

  call(DEV_TOKENS.member, 'addVoucher', { group_id: parents.id, type_id: goodPharm, code: '2000000000016', balance: 100 });
  return gas;
}
