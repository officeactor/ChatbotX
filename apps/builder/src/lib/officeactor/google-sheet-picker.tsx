"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import { SiGoogledrive } from "@icons-pack/react-simple-icons"
import { Loader2Icon } from "lucide-react"
import { useLocale } from "next-intl"
import { useEffect, useState } from "react"
import { useFormContext } from "react-hook-form"
import { toast } from "sonner"
import type { CreateSpreadsheetRequest } from "@/features/spreadsheets/schema/mutation"
import { chooseGoogleSheet, loadGooglePicker } from "./google-picker-api"
import {
  type GoogleSheetPickerSettings,
  getGoogleSheetPickerSettingsAction,
} from "./google-sheet-picker.action"
import { googleSheetTexts } from "./google-sheet-texts"

/**
 * OfficeActor: the button that opens Google's picker in the dialogs that add
 * and edit a spreadsheet, and fills in their name and URL. It stays away until
 * Google is connected and the picker is set up.
 */
export const OfficeActorGoogleSheetPicker = ({
  workspaceId,
}: {
  workspaceId: string
}) => {
  const locale = useLocale()
  const texts = googleSheetTexts(locale)
  const form = useFormContext<CreateSpreadsheetRequest>()
  const [settings, setSettings] = useState<GoogleSheetPickerSettings | null>(
    null,
  )
  const [isReady, setIsReady] = useState(false)
  const [isChoosing, setIsChoosing] = useState(false)

  useEffect(() => {
    let isOpen = true
    const prepare = async () => {
      const result = await getGoogleSheetPickerSettingsAction(workspaceId)
      if (!(isOpen && result?.data)) {
        return
      }
      setSettings(result.data)
      await loadGooglePicker()
      if (isOpen) {
        setIsReady(true)
      }
    }
    prepare().catch(() => toast.error(texts.failed))
    return () => {
      isOpen = false
    }
  }, [workspaceId, texts])

  if (!settings) {
    return null
  }

  const choose = async () => {
    setIsChoosing(true)
    try {
      const chosen = await chooseGoogleSheet(settings, {
        currentUrl: form.getValues("url"),
        locale,
      })
      if (chosen) {
        const options = { shouldDirty: true, shouldValidate: true }
        form.setValue("url", chosen.url, options)
        if (!form.getValues("name")) {
          form.setValue("name", chosen.name, options)
        }
      }
    } catch {
      toast.error(texts.failed)
    } finally {
      setIsChoosing(false)
    }
  }

  return (
    <div className="space-y-1.5">
      <Button
        className="w-full"
        disabled={!isReady || isChoosing}
        onClick={choose}
        type="button"
        variant="outline"
      >
        {isChoosing ? (
          <Loader2Icon className="animate-spin" />
        ) : (
          <SiGoogledrive className="size-4" />
        )}
        {texts.choose}
      </Button>
      <p className="text-muted-foreground text-xs">{texts.hint}</p>
    </div>
  )
}
