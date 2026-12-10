/** Errors whose message is safe to show to the user (Bahasa Indonesia). */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Anda tidak memiliki akses untuk tindakan ini") {
    super(message);
    this.name = "ForbiddenError";
  }
}
