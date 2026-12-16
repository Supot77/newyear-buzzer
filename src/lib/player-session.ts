export function isSessionInvalidResponse(httpStatus: number, code?: unknown): boolean {
  return httpStatus === 401 || code === "PLAYER_NOT_FOUND" || code === "UNAUTHORIZED_PLAYER";
}
