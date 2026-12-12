import bcrypt from "bcrypt";

const saltRounds = 10;
const minPasswordBytes = 12;
const maxPasswordBytes = 72;

export const hashPassword = async (password: string) => {
    const salt = await bcrypt.genSalt(saltRounds);
    return bcrypt.hash(password, salt);
};

export const isPasswordWithinByteLimits = (password: string) => {
    const passwordBytes = Buffer.byteLength(password, "utf8");
    return (
        passwordBytes >= minPasswordBytes && passwordBytes <= maxPasswordBytes
    );
};

export const comparePassword = async (password?: string, hash?: string) => {
    if (!hash || !password) return false;
    return bcrypt.compare(password, hash);
};
