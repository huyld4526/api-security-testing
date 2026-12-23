import { isIP } from "node:net";
import { z } from "zod";
import { targetSchema } from "../validators/target.validator.js";
import { isExactPath } from "../validators/scope-policy.validator.js";

// The only permitted address is loopback INSIDE an approved networkless
// target container. A caller cannot select an IP literal or a Docker name.
export const tcpOrigin = targetSchema.shape.baseUrl.refine(value => {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol)) return false;
  const h = url.hostname;
  return !isIP(h) && /^[a-z0-9.-]+\.[a-z]{2,63}$/.test(h) &&
    !/(^|\.)(localhost|local|internal|docker|metadata|arpa)$/.test(h) &&
    !/^(metadata|localhost)\./.test(h);
});
export const tcpPath = z.string().refine(s => isExactPath(s, 8192));
export const tcpPin = z.strictObject({
  baseUrl: tcpOrigin, address: z.literal("127.0.0.1"), port: z.int().min(1).max(65535),
  ca: z.string().max(16384).regex(/^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----\s*$/).optional(),
}).refine(pin => {
  const url = URL.parse(pin.baseUrl);
  return !!url && pin.port === Number(url.port || (url.protocol === "https:" ? 443 : 80)) &&
    (!pin.ca || url.protocol === "https:");
});
export type TcpPin = z.infer<typeof tcpPin>;

export const tcpTarget = z.strictObject({
  pin: tcpPin, containerId: z.string().regex(/^[a-f0-9]{64}$/),
  evidence: z.enum(["DOCKER_V1", "UNAVAILABLE"]),
  ingress: z.strictObject({
    receiverId: z.string().regex(/^[a-f0-9]{64}$/),
    volume: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,100}$/),
  }).optional(),
}).refine(t => !t.ingress || (t.ingress.receiverId !== t.containerId &&
  t.evidence === "DOCKER_V1" && t.pin.port >= 1024));
export type TcpTarget = z.infer<typeof tcpTarget>;

export function verifyAnswers(pin: TcpPin, addresses: readonly { address: string; family: number }[]) {
  return addresses.length === 1 && addresses[0].family === 4 && addresses[0].address === pin.address;
}
