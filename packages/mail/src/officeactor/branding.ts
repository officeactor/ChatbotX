import { esc } from "../emails/base-template"
import type {
  DynamicEmailProps,
  MailElementSchema,
} from "../emails/dynamic-template"

// OfficeActor's look in emails (OFFICEACTOR-CHANGES.md → Branding). The mail
// package cannot import @chatbotx.io/business, which depends on it, so it reads
// the switch itself; the worker sends the emails.
export const isOfficeActorBrandingEnabled = (): boolean =>
  process.env.OFFICEACTOR_BRANDING?.trim() === "true"

/**
 * Replaces "⚡ Built with chatbotx.io". The same text is in
 * packages/business/src/officeactor/branding.ts and
 * apps/builder/src/lib/officeactor/branding.ts.
 */
export const OFFICEACTOR_BRANDING_TITLE = "Erstellt mit OfficeActor"

const OFFICEACTOR_WEBSITE = "https://officeactor.de"

/**
 * Upstream's `buildMjmlTemplate` with OfficeActor's footer, a link to its
 * website, instead of "⚡ Built with chatbotx.io". Everything else must stay as
 * upstream builds it: __tests__/officeactor-dynamic-template.test.ts compares
 * both.
 */
export const buildOfficeActorMjmlTemplate = (
  props: DynamicEmailProps,
  elementToMjml: (element: MailElementSchema) => string,
): string => {
  const { elements: els } = props
  const bodyElements = els.map(elementToMjml).join("\n")

  return `
    <mjml>
      <mj-head>
        <mj-preview>
          ${esc(props.preheader)}
        </mj-preview>
      </mj-head>
      <mj-body background-color="#ffffff">
        ${bodyElements}

        <mj-section>
          <mj-column>
            <mj-text font-size="12px" color="#888" padding="16px 0 0 0"><a href="${OFFICEACTOR_WEBSITE}" style="color: #888888; text-decoration: none;">${OFFICEACTOR_BRANDING_TITLE}</a></mj-text>
          </mj-column>
        </mj-section>
      </mj-body>
    </mjml>
  `
}
