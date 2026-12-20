/** Errors carry an HTTP status; the app turns them into {"detail": "..."} like the old FastAPI API. */
export class ApiError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 422 | 500 | 502 | 503,
    message: string,
  ) {
    super(message)
  }
}

export const notFound = (what: string) => new ApiError(404, `${what} not found`)
