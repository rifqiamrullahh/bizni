/**
 * Application adapter for the platform-independent shared pricing engine.
 * Keep all pricing rules in packages/domain so Windows, Android, and LAN
 * clients use exactly the same arithmetic and discount policy.
 */
export * from "../../../packages/domain/src/pricing";
