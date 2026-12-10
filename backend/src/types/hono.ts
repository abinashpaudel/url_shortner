/** Hono environment shared by the app and all middleware/handlers. */
export type AppEnv = {
  Variables: {
    requestId: string;
  };
};
