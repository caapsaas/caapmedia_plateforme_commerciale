import { attachThirdParty } from './journalization.service';

const saleLines = [
  { accountNumber: '411000', debitAmount: 1000, creditAmount: 0 },
  { accountNumber: '701000', debitAmount: 0, creditAmount: 1000 },
];

describe('attachThirdParty', () => {
  it('rattache le client à la seule ligne 411', () => {
    const [client, sale] = attachThirdParty(saleLines, {
      type: 'CUSTOMER',
      id: 'cus_1',
      name: 'Client A',
    });
    expect(client).toMatchObject({
      thirdPartyType: 'CUSTOMER',
      thirdPartyId: 'cus_1',
      thirdPartyName: 'Client A',
    });
    expect(sale).not.toHaveProperty('thirdPartyId');
  });

  it('ignore un fournisseur sur une écriture sans compte 401', () => {
    const lines = attachThirdParty(saleLines, {
      type: 'SUPPLIER',
      id: 'sup_1',
      name: 'Fournisseur B',
    });
    expect(lines.some((line) => 'thirdPartyId' in line)).toBe(false);
  });

  it('laisse les lignes intactes sans tiers', () => {
    expect(attachThirdParty(saleLines)).toBe(saleLines);
  });
});
