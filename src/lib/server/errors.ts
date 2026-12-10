export class SupabasePersistenceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 503, code = "SUPABASE_ERROR") {
    super(message);
    this.name = "SupabasePersistenceError";
    this.status = status;
    this.code = code;
  }
}
