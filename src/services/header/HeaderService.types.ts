export interface HeaderColumn {
  header: string
  column: number
  /**
   * Data type the Visualization API reports for the column (`string`,
   * `number`, `boolean`, `date`, ...). Only known in public mode, where
   * filters run server-side and literals must match the column type.
   */
  type?: string
}

export interface SingleColumn {
  header: string
  values: string[]
}
