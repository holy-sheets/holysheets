export interface CreateSheetOptions {
  /**
   * Column names, written to the first row of the new sheet. With them the
   * sheet is ready for `base()`, `insert` and the find methods.
   */
  headers?: readonly string[]
  /** 0-based position among the spreadsheet's sheets. Defaults to the end. */
  index?: number
  /** Number of rows in the grid. Google's default is 1000. */
  rowCount?: number
  /**
   * Number of columns in the grid. Google's default is 26. Raised to the
   * number of headers when there are more headers than columns.
   */
  columnCount?: number
}

export interface CreatedSheet {
  /** The ID Google uses for the sheet, as in the `gid` of its URL. */
  sheetId: number
  title: string
  /** 0-based position among the spreadsheet's sheets. */
  index: number
  rowCount: number
  columnCount: number
  /** The headers as written: trimmed, in order. */
  headers: string[]
}
