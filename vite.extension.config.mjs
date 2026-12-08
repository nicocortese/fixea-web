import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "path";
import { viteStaticCopy } from "vite-plugin-static-copy";

const DEV_API_BASE = "http://localhost:3000";

// Reencoda bytes Latin-1 sueltos (típico de archivos guardados con la página
// de código de Windows) sin tocar las secuencias multibyte que ya son UTF-8
// válidas. Evita textos con acentos mal codificados que rompen content scripts.
function repairUtf8(buf) {
  const out = [];
  let i = 0;

  while (i < buf.length) {
    const b = buf[i];

    if (b < 0x80) {
      out.push(b);
      i += 1;
      continue;
    }

    let len = 0;
    if (b >= 0xc2 && b <= 0xdf) len = 2;
    else if (b >= 0xe0 && b <= 0xef) len = 3;
    else if (b >= 0xf0 && b <= 0xf4) len = 4;

    if (len && i + len <= buf.length) {
      const slice = buf.subarray(i, i + len);
      let ok = true;
      for (let k = 1; k < len; k += 1) {
        if ((slice[k] & 0xc0) !== 0x80) {
          ok = false;
          break;
        }
      }
      if (ok) {
        try {
          new TextDecoder("utf-8", { fatal: true }).decode(slice);
        } catch {
          ok = false;
        }
      }
      if (ok) {
        for (let k = 0; k < len; k += 1) out.push(slice[k]);
        i += len;
        continue;
      }
    }

    // Byte inválido aislado: se interpreta como Latin-1 y se reencoda en UTF-8.
    out.push(0xc0 | (b >> 6), 0x80 | (b & 0x3f));
    i += 1;
  }

  return Buffer.from(out);
}

// Tras el build, asegura que los assets copiados queden estrictamente en UTF-8.
// Chrome rechaza content scripts cuyo CSS no sea UTF-8 válido ("No está
// codificado con UTF-8"), así que esto lo garantiza y falla rápido si no puede.
function enforceUtf8Assets(outDir, files) {
  return {
    name: "fixea-enforce-utf8",
    apply: "build",
    closeBundle() {
      for (const file of files) {
        const target = resolve(outDir, file);

        let bytes;
        try {
          bytes = readFileSync(target);
        } catch {
          continue; // el asset no se generó en este build
        }

        let normalized;
        try {
          normalized = Buffer.from(
            new TextDecoder("utf-8", { fatal: true }).decode(bytes),
            "utf8",
          );
        } catch {
          normalized = repairUtf8(bytes);
        }

        // Validación final: si aún no es UTF-8 estricto, abortamos el build.
        new TextDecoder("utf-8", { fatal: true }).decode(normalized);

        if (!normalized.equals(bytes)) {
          writeFileSync(target, normalized);
          console.log(`[fixea-extension] ${file} reescrito en UTF-8 válido`);
        }
      }
    },
  };
}

// Normaliza la URL del backend y falla rápido si falta en producción, para no
// publicar una extensión que apunte silenciosamente a localhost.
function resolveApiBase(mode, rawValue) {
  const value = typeof rawValue === "string" ? rawValue.trim() : "";

  if (!value) {
    if (mode === "development") return DEV_API_BASE;

    throw new Error(
      `[fixea-extension] Falta VITE_FIXEA_API_BASE para el modo "${mode}". ` +
        `Definila en .env.${mode} o en .env.${mode}.local.`,
    );
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch (error) {
    throw new Error(
      `[fixea-extension] VITE_FIXEA_API_BASE no es una URL válida: "${value}"`,
    );
  }

  if (parsed.pathname && parsed.pathname !== "/") {
    throw new Error(
      `[fixea-extension] VITE_FIXEA_API_BASE no puede incluir un path ` +
        `("${parsed.pathname}"). Usá sólo el origen, ej: https://tu-dominio.com`,
    );
  }

  if (mode === "production") {
    const hostname = parsed.hostname.toLowerCase();
    const isPlaceholder =
      hostname === "example.com" || hostname.endsWith(".example.com");
    const isLoopback =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]";

    if (isPlaceholder) {
      throw new Error(
        "[fixea-extension] VITE_FIXEA_API_BASE sigue siendo un placeholder " +
          "(example.com). Configurá el dominio real en .env.production o " +
          "en .env.production.local antes de compilar para producción.",
      );
    }

    if (isLoopback) {
      throw new Error(
        "[fixea-extension] Un build de producción no puede apuntar a " +
          `${parsed.origin}. Configurá el dominio real en .env.production.local.`,
      );
    }
  }

  return parsed.origin;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const apiBase = resolveApiBase(mode, env.VITE_FIXEA_API_BASE);

  console.log(`[fixea-extension] Build "${mode}" → API base: ${apiBase}`);

  return {
    // El public/ del sitio web (svgs, logos) no pertenece a la extensión.
    publicDir: false,
    // Se inyecta como constante en build-time: el service worker (script
    // clásico) y los content scripts no pueden leer process.env en runtime.
    define: {
      __FIXEA_API_BASE__: JSON.stringify(apiBase),
    },
    plugins: [
      react(),
      viteStaticCopy({
        targets: [
          { src: "extension/manifest.json", dest: ".", rename: { stripBase: 1 } },
          { src: "extension/content.css", dest: ".", rename: { stripBase: 1 } },
          { src: "extension/popup.html", dest: ".", rename: { stripBase: 1 } },
          { src: "extension/icons/**/*", dest: "icons", rename: { stripBase: 2 } },
        ],
      }),
      // Corre al final del build, después de static-copy: normaliza y valida
      // que content.css / manifest.json / popup.html queden en UTF-8 estricto.
      enforceUtf8Assets("dist-extension", [
        "content.css",
        "manifest.json",
        "popup.html",
      ]),
    ],
    build: {
      outDir: "dist-extension",
      emptyOutDir: true,
      rollupOptions: {
        input: {
          content: resolve(__dirname, "extension/content.jsx"),
          background: resolve(__dirname, "extension/background.js"),
          popup: resolve(__dirname, "extension/popup.js"),
        },
        output: {
          entryFileNames: "[name].js",
          chunkFileNames: "[name].js",
          assetFileNames: "[name].[ext]",
        },
      },
    },
  };
});
