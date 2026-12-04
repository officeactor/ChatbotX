import type { Metadata } from "next"
import { isOfficeActorBrandingEnabled } from "./branding"

const BRAND = "/brand/officeactor"

/**
 * OfficeActor's favicon, home-screen icon and web app manifest, spread over
 * the root layout's metadata. Files under /brand pass the proxy without a
 * session. Nothing while the branding is off.
 */
export const officeActorMetadata = (): Pick<Metadata, "icons" | "manifest"> =>
  isOfficeActorBrandingEnabled()
    ? {
        icons: [
          { rel: "icon", url: `${BRAND}/favicon.ico`, sizes: "64x64" },
          { rel: "icon", url: `${BRAND}/favicon.svg`, type: "image/svg+xml" },
          {
            rel: "apple-touch-icon",
            url: `${BRAND}/apple-touch-icon.png`,
            sizes: "180x180",
          },
        ],
        manifest: `${BRAND}/site.webmanifest`,
      }
    : {}
