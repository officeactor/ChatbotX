import type { API, TikTok } from "tca-js"

/**
 * OfficeActor: tca-js talks to TikTok's Singapore message servers only. They
 * refuse the session of a German account (`store-idc` US-EastRed) with 200005
 * right after a good login, while TikTok's general servers accept it (tested
 * on 2026-12-29: reading and live messages; TikTok blocked the reply, see
 * OFFICEACTOR-CHANGES.md). Accounts TikTok keeps in Singapore stay on upstream's servers.
 */
const SINGAPORE_IDC = /^(?:alisg|sg)/i
const SINGAPORE_API = "https://im-api-sg.tiktok.com/"
const GENERAL_API = "https://im-api.tiktok.com/"
const SINGAPORE_SOCKET = "wss://im-ws-sg.tiktok.com/"
const GENERAL_SOCKET = "wss://im-ws.tiktok.com/"

/** The parts of a logged-in client whose addresses change. */
type ClientInternals = {
  ctx: { fetch: (url: string, init?: RequestInit) => Promise<Response> }
  listener: { url: () => string }
}

export const useGeneralMessageHosts = (api: API): API => {
  const idc = api.getCookies().find(({ name }) => name === "store-idc")?.value
  if (!idc || SINGAPORE_IDC.test(idc)) {
    return api
  }
  const { ctx, listener } = api as unknown as ClientInternals
  const fetchUpstream = ctx.fetch.bind(ctx)
  ctx.fetch = (url, init) =>
    fetchUpstream(url.replace(SINGAPORE_API, GENERAL_API), init)
  const urlUpstream = listener.url.bind(listener)
  listener.url = () => urlUpstream().replace(SINGAPORE_SOCKET, GENERAL_SOCKET)
  return api
}

/** Every login of `client` returns an API on the servers of its account. */
export const officeActorMessageHosts = (client: typeof TikTok): void => {
  const { login } = client.prototype
  client.prototype.login = async function (credentials) {
    return useGeneralMessageHosts(await login.call(this, credentials))
  }
}
