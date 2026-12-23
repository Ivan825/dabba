/** Rupees as people in India write them: ₹2,500, ₹1,25,000. Whole rupees (the dataset has no paise). */
export const inr = (n: number | string) => `₹${Math.round(Number(n)).toLocaleString("en-IN")}`;
