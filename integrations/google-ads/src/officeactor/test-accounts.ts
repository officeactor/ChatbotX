import { customerIdSchema } from "@chatbotx.io/utils/google-click"
import { z } from "zod"
import { listAccessibleCustomers } from "../apis/google-ads"
import { rescueGoogleAds } from "../exception"
import {
  adsHeaders,
  type GoogleAdsCredentials,
  googleAdsHttp,
} from "../lib/http-client"
import { sanitizeGoogleAdsError } from "../lib/sanitize"
import { googleAdsLogger } from "../logger"

/**
 * OfficeActor: Google lists every test account as canceled (no billing), so
 * upstream's candidate list, which keeps only ENABLED accounts, never offers
 * one. This adds the user's test accounts (`customer.test_account`), directly
 * reachable ones and the clients of a test manager, so a connection can be
 * shown end to end without a production account. Production accounts are left
 * to upstream's rules. Conversion uploads to test accounts are refused by
 * Google; only connecting and reading work.
 */

type TestAccount = {
  customerId: string
  loginCustomerId: string | null
  descriptiveName: string | null
  currencyCode: string | null
}

const CUSTOMER_QUERY =
  "SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.manager, customer.test_account FROM customer LIMIT 1"

const CLIENTS_QUERY =
  "SELECT customer_client.id, customer_client.descriptive_name, customer_client.currency_code, customer_client.test_account FROM customer_client WHERE customer_client.manager = false"

const rowSchema = z.object({
  customer: z
    .object({
      id: z.string(),
      descriptiveName: z.string().optional(),
      currencyCode: z.string().optional(),
      manager: z.boolean().optional(),
      testAccount: z.boolean().optional(),
    })
    .optional(),
  customerClient: z
    .object({
      id: z.string(),
      descriptiveName: z.string().optional(),
      currencyCode: z.string().optional(),
      testAccount: z.boolean().optional(),
    })
    .optional(),
})

const responseSchema = z.array(
  z.object({ results: z.array(rowSchema).default([]) }),
)

const search = async (
  credentials: GoogleAdsCredentials,
  customerId: string,
  query: string,
) =>
  responseSchema
    .parse(
      await rescueGoogleAds(() =>
        googleAdsHttp.post<unknown>(
          `customers/${customerIdSchema.parse(customerId)}/googleAds:searchStream`,
          { headers: adsHeaders(credentials), json: { query } },
        ),
      ),
    )
    .flatMap((batch) => batch.results)

const logSkipped = (customerId: string, err: unknown) =>
  googleAdsLogger.warn(
    { err: sanitizeGoogleAdsError(err).message, customerId },
    "google ads: test account lookup skipped",
  )

const testAccountsOf = async (
  credentials: Omit<GoogleAdsCredentials, "loginCustomerId">,
  customerId: string,
): Promise<TestAccount[]> => {
  const [row] = await search(credentials, customerId, CUSTOMER_QUERY)
  const customer = row?.customer
  if (!customer?.testAccount) {
    return []
  }
  if (!customer.manager) {
    return [
      {
        customerId: customer.id,
        loginCustomerId: null,
        descriptiveName: customer.descriptiveName ?? null,
        currencyCode: customer.currencyCode ?? null,
      },
    ]
  }
  const clients = await search(
    { ...credentials, loginCustomerId: customer.id },
    customer.id,
    CLIENTS_QUERY,
  )
  return clients.flatMap(({ customerClient }) =>
    customerClient?.testAccount
      ? [
          {
            customerId: customerClient.id,
            loginCustomerId: customer.id,
            descriptiveName: customerClient.descriptiveName ?? null,
            currencyCode: customerClient.currencyCode ?? null,
          },
        ]
      : [],
  )
}

/**
 * The test accounts the user can reach that `known` does not hold yet. A failed
 * lookup is logged and skipped: it never hides upstream's candidates or fails
 * the connect.
 */
export const officeActorTestAccounts = async (
  credentials: Omit<GoogleAdsCredentials, "loginCustomerId">,
  known: { customerId: string }[],
): Promise<TestAccount[]> => {
  let accessible: string[]
  try {
    accessible = await listAccessibleCustomers(credentials)
  } catch (err) {
    logSkipped("", err)
    return []
  }
  const seen = new Set(known.map((account) => account.customerId))
  const found: TestAccount[] = []
  for (const customerId of accessible) {
    let accounts: TestAccount[]
    try {
      accounts = await testAccountsOf(credentials, customerId)
    } catch (err) {
      logSkipped(customerId, err)
      continue
    }
    for (const account of accounts) {
      if (!seen.has(account.customerId)) {
        seen.add(account.customerId)
        found.push(account)
      }
    }
  }
  return found
}
