export const NANIM_CONFIG = {
  tenantId: "12781853-87f2-4988-8bc6-8419e673b38a",
  slug: "nanim-food",
  name: "NANIM FOOD",
  branches: [
    { id: 3, name: "1-filial" },
    { id: 4, name: "2-filial" },
  ],
  totalTables: 9,
};

export function formatUZS(amount) {
  return `${Number(amount || 0).toLocaleString("ru-RU")} so'm`;
}
