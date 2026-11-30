/** Paise as rupees: 2950000 -> "₹29,500". */
export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
