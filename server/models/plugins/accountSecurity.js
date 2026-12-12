const { hashPassword, verifyPassword } = require('../../utils/password');

const MAX_FAILED_ATTEMPTS = 5;
const BASE_LOCK_MS = 15 * 60 * 1000; // 15 minutos
const MAX_LOCK_MS = 24 * 60 * 60 * 1000; // 24 horas

// Campos que nunca deben salir en una respuesta JSON
const HIDDEN_FIELDS = [
  'password',
  'tokenVersion',
  'failedLoginAttempts',
  'lockUntil',
  'passwordChangedAt',
  'mfaSecret',
  'mfaLastUsedStep',
  '__v',
];

// Plugin común para Student, Company y Admin: credenciales, bloqueo y revocación de sesiones
const accountSecurity = (schema) => {
  schema.add({
    password: {
      type: String,
      required: [true, 'La contraseña es obligatoria'],
      select: false,
    },
    emailVerified: { type: Boolean, default: false },
    // Se incrementa para invalidar todos los tokens emitidos (logout global, cambio de contraseña, suspensión)
    tokenVersion: { type: Number, default: 0, select: false },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, default: null, select: false },
    passwordChangedAt: { type: Date, select: false },
    lastLoginAt: { type: Date },
  });

  // Hashear la contraseña con Argon2id antes de guardar
  schema.pre('save', async function () {
    if (!this.isModified('password')) return;
    this.password = await hashPassword(this.password);
    // Un rehash por migración de algoritmo no es un cambio de contraseña real
    if (!this.isNew && !this.$locals.skipPasswordChangedAt) this.passwordChangedAt = new Date();
    this.$locals.skipPasswordChangedAt = false;
  });

  // Compara la contraseña. Si el hash es antiguo (bcrypt) se marca para rehash al guardar.
  schema.methods.comparePassword = async function (plain) {
    const { valid, needsRehash } = await verifyPassword(this.password, plain);
    if (valid && needsRehash) {
      this.password = plain;
      this.$locals.skipPasswordChangedAt = true;
    }
    return valid;
  };

  schema.methods.isLocked = function () {
    return Boolean(this.lockUntil && this.lockUntil.getTime() > Date.now());
  };

  // Incremento atómico de intentos fallidos con bloqueo progresivo
  schema.methods.registerFailedLogin = async function () {
    const Model = this.constructor;
    const updated = await Model.findByIdAndUpdate(
      this._id,
      { $inc: { failedLoginAttempts: 1 } },
      { returnDocument: 'after', projection: { failedLoginAttempts: 1 } }
    );
    const attempts = updated?.failedLoginAttempts || 0;
    if (attempts >= MAX_FAILED_ATTEMPTS) {
      const exponent = attempts - MAX_FAILED_ATTEMPTS;
      const lockMs = Math.min(BASE_LOCK_MS * 2 ** exponent, MAX_LOCK_MS);
      await Model.updateOne({ _id: this._id }, { lockUntil: new Date(Date.now() + lockMs) });
      return { locked: true, attempts };
    }
    return { locked: false, attempts };
  };

  // Login exitoso: limpia contadores y guarda un posible rehash de la contraseña
  schema.methods.registerSuccessfulLogin = async function () {
    this.failedLoginAttempts = 0;
    this.lockUntil = null;
    this.lastLoginAt = new Date();
    await this.save({ validateModifiedOnly: true });
  };

  schema.set('toJSON', {
    virtuals: true,
    transform: (doc, ret) => {
      HIDDEN_FIELDS.forEach((field) => delete ret[field]);
      return ret;
    },
  });
};

module.exports = accountSecurity;
