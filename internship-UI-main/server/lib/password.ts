import bcrypt from "bcryptjs";

export const hash   = (plain: string) => bcrypt.hash(plain, 10);
export const verify = (hashed: string, plain: string) => bcrypt.compare(plain, hashed);
