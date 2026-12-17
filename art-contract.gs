const DATE_FORMAT = "dd/MM/yyyy"

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("⚡ DEV Tools")
    .addItem("Format and Validate Date Columns", "formatDateColsIJ")
    .addItem("Apply Status Formatting", "applyFormattingActiveSheet")
    .addSeparator()
    .addItem("Format Date Columns (all sheets)", "formatDateColsAllSheets")
    .addItem("Apply Status Formatting (all sheets)", "applyFormattingAllSheets")
    .addToUi()
}

/**
 * Formats and validates I and J on the active sheet.
 */
function formatDateColsIJ() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  const sheet = ss.getActiveSheet()

  formatDateCols(sheet)

  ss.toast(
    "Date formatting and validation applied to columns I and J.",
    sheet.getName(),
    3,
  )
}

/**
 * Formats and validates I and J on every sheet of the spreadsheet.
 */
function formatDateColsAllSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  const sheets = ss.getSheets()

  sheets.forEach((sheet) => formatDateCols(sheet))

  ss.toast(
    `Date formatting applied to ${sheets.length} sheet(s).`,
    "All sheets",
    3,
  )
}

/**
 * Shared by the active-sheet and all-sheets entry points.
 */
function formatDateCols(sheet) {
  const lastRow = sheet.getMaxRows()

  const validation = SpreadsheetApp.newDataValidation()
    .requireDate()
    .setAllowInvalid(false)
    .setHelpText("Please enter a valid date.")
    .build()

  sheet
    .getRange(`I2:J${lastRow}`)
    .setNumberFormat(DATE_FORMAT)
    .setDataValidation(validation)
}

/**
 * When column H is edited or pasted as "Update",
 * writes the current timestamp to I on the same row.
 * Runs on every tab in this spreadsheet.
 */
function onEdit(e) {
  if (!e || !e.range) {
    return
  }

  const range = e.range
  const firstRow = Math.max(range.getRow(), 2)
  const lastRow = range.getLastRow()

  if (firstRow > lastRow) {
    return
  }

  const touchesH = range.getColumn() <= 8 && range.getLastColumn() >= 8
  const touchesJ = range.getColumn() <= 10 && range.getLastColumn() >= 10

  if (!touchesH && !touchesJ) {
    return
  }

  const sheet = range.getSheet()
  const rowCount = lastRow - firstRow + 1

  if (touchesH) {
    const statuses = sheet.getRange(firstRow, 8, rowCount, 1).getValues()
    const now = new Date()

    statuses.forEach(([status], index) => {
      if (status === "") {
        return
      }

      const row = firstRow + index
      const isNotYet =
        typeof status === "string" && status.trim().toLowerCase() === "not yet"

      if (isNotYet) {
        sheet.getRange(row, 9, 1, 2).clearContent()
      } else {
        sheet.getRange(row, 9).setValue(now).setNumberFormat(DATE_FORMAT)
        sheet.getRange(row, 10).clearContent()
      }
    })

    return
  }

  const values = sheet.getRange(firstRow, 9, rowCount, 2).getValues()
  const timeZone = sheet.getParent().getSpreadsheetTimeZone()

  values.forEach(([artDate, devDate], index) => {
    if (
      !(artDate instanceof Date) ||
      !(devDate instanceof Date) ||
      isNaN(artDate.getTime()) ||
      isNaN(devDate.getTime())
    ) {
      return
    }

    const artDay = Utilities.formatDate(artDate, timeZone, "yyyy-MM-dd")
    const devDay = Utilities.formatDate(devDate, timeZone, "yyyy-MM-dd")

    if (devDay >= artDay) {
      sheet.getRange(firstRow + index, 8).setValue("DONE")
    }
  })
}

/**
 * Replaces the H/I/J conditional formatting rules on the active sheet.
 */
function applyFormattingActiveSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  const sheet = ss.getActiveSheet()

  applyFormatting(sheet)

  ss.toast(
    "Status formatting applied to columns H, I, and J.",
    sheet.getName(),
    3,
  )
}

/**
 * Replaces the H/I/J conditional formatting rules on every sheet.
 */
function applyFormattingAllSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  const sheets = ss.getSheets()

  sheets.forEach((sheet) => applyFormatting(sheet))

  ss.toast(
    `Status formatting applied to ${sheets.length} sheet(s).`,
    "All sheets",
    3,
  )
}

/**
 * Replaces the H/I/J conditional formatting rules on one sheet.
 * Rules that do not touch columns H, I or J are kept.
 * Formulas use semicolons for a Vietnamese spreadsheet locale.
 */
function applyFormatting(sheet) {
  const lastRow = sheet.getMaxRows()

  const artRange = sheet.getRange(`H2:H${lastRow}`)
  const dateRange = sheet.getRange(`I2:J${lastRow}`)
  const devRange = sheet.getRange(`J2:J${lastRow}`)

  // Keep every rule that does not touch columns H, I or J.
  const keptRules = sheet.getConditionalFormatRules().filter((rule) =>
    rule.getRanges().every((range) => {
      return range.getLastColumn() < 8 || range.getColumn() > 10
    }),
  )

  const artColors = [
    ["New", "#ffff00"],
    ["DONE", "#b7e1cd"],
    ["Not yet", "#f4cccc"],
    ["Update", "#f6b26b"],
    ["N/A", "#ffffff"],
  ]

  const artRules = artColors.map(([text, color]) =>
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextContains(text)
      .setBackground(color)
      .setRanges([artRange])
      .build(),
  )

  // Relative column reference: checks I in column I and J in column J.
  const invalidDateRule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=AND(I2<>"";NOT(ISNUMBER(I2)))')
    .setBackground("#f4cccc")
    .setRanges([dateRange])
    .build()

  // Light orange = the pair of dates is incomplete, one side is missing:
  //   I has a date and J is empty (dev has not finished yet)
  //   I is empty and J has a date (finish date without a start date)
  // White = both empty (row not started).
  // J before I = outdated: orange + bold. J on or after I = on time: green.
  const devStatusRules = [
    {
      formula: '=AND($J2="";ISNUMBER($I2))',
      color: "#fce5cd",
      bold: false,
    },
    {
      formula: '=AND($I2="";ISNUMBER($J2))',
      color: "#fce5cd",
      bold: false,
    },
    {
      formula: '=AND($J2="";NOT(ISNUMBER($I2)))',
      color: "#ffffff",
      bold: false,
    },
    {
      formula: "=AND(ISNUMBER($I2);ISNUMBER($J2);INT($J2)<INT($I2))",
      color: "#f6b26b",
      bold: true,
    },
    {
      formula: "=AND(ISNUMBER($I2);ISNUMBER($J2);INT($J2)>=INT($I2))",
      color: "#b7e1cd",
      bold: false,
    },
  ]

  const devRules = devStatusRules.map(({ formula, color, bold }) =>
    SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(formula)
      .setBackground(color)
      .setBold(bold)
      .setRanges([devRange])
      .build(),
  )

  sheet.setConditionalFormatRules([
    ...keptRules,
    invalidDateRule,
    ...artRules,
    ...devRules,
  ])
}
