// Genera el par de llaves Ed25519 para firmar los QR.
// Uso: node scripts/generar-claves-qr.mjs  → pega las dos líneas en .env.local
import { generateKeyPairSync } from "node:crypto";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const priv = privateKey.export({ type: "pkcs8", format: "pem" });
const pub = publicKey.export({ type: "spki", format: "pem" });
console.log(`QR_PRIVATE_KEY=${Buffer.from(priv).toString("base64")}`);
console.log(`NEXT_PUBLIC_QR_PUBLIC_KEY=${Buffer.from(pub).toString("base64")}`);
