"use client"

import {
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@chatbotx.io/ui/components/ui/accordion"
import { OFFICEACTOR_BRANDING_TITLE, OFFICEACTOR_WEBSITE } from "./branding"

/**
 * The persistent menu's locked "Built with" row as OfficeActor shows it: its
 * label and the website its link leads to. Like upstream's row in community
 * edition, it has no delete button.
 */
export const OfficeActorBrandingMenuRow = () => (
  <AccordionItem className="flex flex-col gap-6" value="branding">
    <div className="flex items-start gap-2">
      <div className="flex-1">
        <AccordionTrigger>{OFFICEACTOR_BRANDING_TITLE}</AccordionTrigger>
      </div>
    </div>
    <AccordionContent>
      <div className="break-all px-1 text-muted-foreground text-sm">
        {OFFICEACTOR_WEBSITE}
      </div>
    </AccordionContent>
  </AccordionItem>
)
