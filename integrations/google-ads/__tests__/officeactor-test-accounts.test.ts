import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  get: vi.fn(),
  warn: vi.fn(),
}))

vi.mock("../src/lib/http-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/http-client")>()
  return { ...actual, googleAdsHttp: { post: mocks.post, get: mocks.get } }
})
vi.mock("../src/logger", () => ({
  googleAdsLogger: { warn: mocks.warn, info: vi.fn() },
}))

const { officeActorTestAccounts } = await import(
  "../src/officeactor/test-accounts"
)

const credentials = { accessToken: "tok" }
const MANAGER = "4709701417"
const CLIENT = "9334485180"
const PRODUCTION = "1234567890"

const customerRow = (id: string, manager: boolean, testAccount: boolean) => [
  {
    results: [
      {
        customer: {
          id,
          descriptiveName: `Account ${id}`,
          currencyCode: "EUR",
          manager,
          testAccount,
        },
      },
    ],
  },
]

beforeEach(() => vi.clearAllMocks())

describe("officeActorTestAccounts", () => {
  test("offers the clients of a test manager through that manager", async () => {
    mocks.get.mockResolvedValue({ resourceNames: [`customers/${MANAGER}`] })
    mocks.post.mockImplementation((url: string, options) => {
      if (options.json.query.includes("FROM customer_client")) {
        expect(options.headers["login-customer-id"]).toBe(MANAGER)
        return Promise.resolve([
          {
            results: [
              {
                customerClient: {
                  id: CLIENT,
                  descriptiveName: "Miele Center Mescher (Test)",
                  currencyCode: "EUR",
                  testAccount: true,
                },
              },
            ],
          },
        ])
      }
      expect(url).toBe(`customers/${MANAGER}/googleAds:searchStream`)
      return Promise.resolve(customerRow(MANAGER, true, true))
    })

    await expect(officeActorTestAccounts(credentials, [])).resolves.toEqual([
      {
        customerId: CLIENT,
        loginCustomerId: MANAGER,
        descriptiveName: "Miele Center Mescher (Test)",
        currencyCode: "EUR",
      },
    ])
  })

  test("offers a directly reachable test account and leaves production accounts to upstream", async () => {
    mocks.get.mockResolvedValue({
      resourceNames: [`customers/${CLIENT}`, `customers/${PRODUCTION}`],
    })
    mocks.post.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes(CLIENT)
          ? customerRow(CLIENT, false, true)
          : customerRow(PRODUCTION, false, false),
      ),
    )

    await expect(officeActorTestAccounts(credentials, [])).resolves.toEqual([
      {
        customerId: CLIENT,
        loginCustomerId: null,
        descriptiveName: `Account ${CLIENT}`,
        currencyCode: "EUR",
      },
    ])
  })

  test("skips accounts upstream already offers", async () => {
    mocks.get.mockResolvedValue({ resourceNames: [`customers/${CLIENT}`] })
    mocks.post.mockResolvedValue(customerRow(CLIENT, false, true))

    await expect(
      officeActorTestAccounts(credentials, [{ customerId: CLIENT }]),
    ).resolves.toEqual([])
  })

  test("a failed lookup is logged without secrets and never thrown", async () => {
    mocks.get.mockResolvedValue({
      resourceNames: [`customers/${MANAGER}`, `customers/${CLIENT}`],
    })
    mocks.post.mockImplementation((url: string) =>
      url.includes(MANAGER)
        ? Promise.reject(new Error("denied Bearer ya29.secret"))
        : Promise.resolve(customerRow(CLIENT, false, true)),
    )

    const accounts = await officeActorTestAccounts(credentials, [])

    expect(accounts.map((account) => account.customerId)).toEqual([CLIENT])
    expect(mocks.warn).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(mocks.warn.mock.calls)).not.toContain("ya29.secret")
  })

  test("returns nothing when the account list cannot be read", async () => {
    mocks.get.mockRejectedValue(new Error("network down"))

    await expect(officeActorTestAccounts(credentials, [])).resolves.toEqual([])
    expect(mocks.post).not.toHaveBeenCalled()
  })
})
