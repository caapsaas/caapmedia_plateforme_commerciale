import 'dotenv/config';

const MIN_PASSWORD_LENGTH = 12;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface SeedConfig {
  defaultPassword: string;
  superAdminEmail: string;
}

/** Lit et valide les variables du seed : aucun mot de passe n'est écrit dans le code. */
export function loadSeedConfig(): SeedConfig {
  const defaultPassword = process.env.SEED_DEFAULT_PASSWORD ?? '';
  const superAdminEmail = (
    process.env.SEED_SUPER_ADMIN_EMAIL ?? 'superadmin@caap.cm'
  ).trim();
  if (defaultPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `SEED_DEFAULT_PASSWORD manquant ou trop court (${MIN_PASSWORD_LENGTH} caractères minimum) dans backend/.env.`,
    );
  }
  if (!EMAIL_PATTERN.test(superAdminEmail)) {
    throw new Error('SEED_SUPER_ADMIN_EMAIL invalide dans backend/.env.');
  }
  return { defaultPassword, superAdminEmail };
}
