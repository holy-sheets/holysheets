import type { HeaderColumn } from '@/services/header/HeaderService.types'
import type { HolySheetsCredentials } from '@/services/google-sheets/types/credentials.type'
import type { RecordSchema } from '@/types/RecordSchema.types'
import type {
  CreatedSheet,
  CreateSheetOptions
} from '@/types/CreateSheet.types'
import type {
  CreatedSpreadsheet,
  CreateSpreadsheetOptions
} from '@/types/CreateSpreadsheet.types'
import type { UserAuthOptions } from '@/auth/userAuth'
import type { Auth } from 'googleapis'
import type { SheetsAdapterService } from '@/types/SheetsAdapterService'
import type {
  InsertOperationOptions,
  OperationConfigs,
  OperationOptions,
  OperationOptionsWithSlice
} from '@/operations/types/BaseOperation.types'
import type { HolySheetsBaseOptions } from '@/mixins/HolySheetsBase/HolySheetsBase'
import type {
  HolySheetsPublicBaseOptions,
  HolySheetsPublicCredentials
} from '@/mixins/HolySheetsPublicBase/HolySheetsPublicBase'

/**
 * Record shape of a table whose columns were not declared. Pass a record type
 * to `base<T>()` (or to the constructor) to get typed columns instead.
 */
export type AnyRecord = Record<string, any>

export interface UpdateOptions<
  RecordType
> extends OperationOptions<RecordType> {
  data: Partial<RecordType>
}

/**
 * Find methods of a public (read-only) table.
 *
 * `Unique` methods reject with `MultipleRecordsFoundForUniqueError` when
 * several records match; `OrThrow` methods reject with `RecordNotFoundError`
 * when none does.
 */
export interface PublicFindOperations<RecordType> {
  findMany: (options?: OperationOptions<RecordType>) => Promise<RecordType[]>
  findFirst: (
    options?: OperationOptions<RecordType>
  ) => Promise<RecordType | undefined>
  findUnique: (
    options?: OperationOptions<RecordType>
  ) => Promise<RecordType | undefined>
  findLast: (
    options?: OperationOptions<RecordType>
  ) => Promise<RecordType | undefined>
  findManyOrThrow: (
    options?: OperationOptions<RecordType>
  ) => Promise<RecordType[]>
  findFirstOrThrow: (
    options?: OperationOptions<RecordType>
  ) => Promise<RecordType>
  findUniqueOrThrow: (
    options?: OperationOptions<RecordType>
  ) => Promise<RecordType>
  findLastOrThrow: (
    options?: OperationOptions<RecordType>
  ) => Promise<RecordType>
}

export interface FindOperations<RecordType> {
  findMany: (
    options?: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  findFirst: (
    options?: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  findUnique: (
    options?: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  findLast: (
    options?: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  findSlice: (
    options: OperationOptionsWithSlice<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  findAll: (
    options?: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  findManyOrThrow: (
    options?: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  findFirstOrThrow: (
    options?: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType>
  findUniqueOrThrow: (
    options?: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType>
  findLastOrThrow: (
    options?: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType>
  findSliceOrThrow: (
    options: OperationOptionsWithSlice<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  findAllOrThrow: (
    options?: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
}

export interface InsertOperations<RecordType> {
  /** Appends the records after the last row and resolves to them. */
  insert: (
    options: InsertOperationOptions<Partial<RecordType>>
  ) => Promise<RecordType[]>
}

/** Update methods resolve to the records as they are after the update. */
export interface UpdateOperations<RecordType> {
  updateMany: (
    options: UpdateOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  updateFirst: (
    options: UpdateOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  updateUnique: (
    options: UpdateOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  updateLast: (
    options: UpdateOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  updateManyOrThrow: (
    options: UpdateOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  updateFirstOrThrow: (
    options: UpdateOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType>
  updateUniqueOrThrow: (
    options: UpdateOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType>
  updateLastOrThrow: (
    options: UpdateOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType>
}

/**
 * Delete methods remove the matching rows. They resolve to the removed records
 * only when called with `{ returnRecords: true }`; otherwise to an empty array
 * (`Many`, `Slice`, `All`) or `undefined` (`First`, `Unique`, `Last`).
 */
export interface DeleteOperations<RecordType> {
  deleteMany: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  deleteFirst: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  deleteUnique: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  deleteLast: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  deleteSlice: (
    options: OperationOptionsWithSlice<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  deleteAll: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  deleteManyOrThrow: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  deleteFirstOrThrow: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  deleteUniqueOrThrow: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  deleteLastOrThrow: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  deleteSliceOrThrow: (
    options: OperationOptionsWithSlice<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  deleteAllOrThrow: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
}

/**
 * Clear methods empty the cells of the matching rows and leave the rows in
 * place. They resolve like the delete methods: to the cleared records only
 * when called with `{ returnRecords: true }`.
 */
export interface ClearOperations<RecordType> {
  clearMany: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  clearFirst: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  clearUnique: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  clearLast: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  clearSlice: (
    options: OperationOptionsWithSlice<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  clearAll: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  clearManyOrThrow: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  clearFirstOrThrow: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  clearUniqueOrThrow: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  clearLastOrThrow: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType | undefined>
  clearSliceOrThrow: (
    options: OperationOptionsWithSlice<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
  clearAllOrThrow: (
    options: OperationOptions<RecordType>,
    configs?: OperationConfigs
  ) => Promise<RecordType[]>
}

/**
 * A sheet read and written with an authenticated client:
 * `new HolySheets({ spreadsheetId, auth }).base<User>('Users')`.
 */
export interface HolySheetsTable<RecordType extends object = AnyRecord>
  extends
    FindOperations<RecordType>,
    InsertOperations<RecordType>,
    UpdateOperations<RecordType>,
    DeleteOperations<RecordType>,
    ClearOperations<RecordType> {
  sheets: SheetsAdapterService
  sheet: string
  spreadsheetId: string
  headerRow: number
  schema?: RecordSchema<RecordType>
  /**
   * Points this instance at a sheet and returns it, typed with the sheet's
   * record. The instance itself changes: use one instance per sheet.
   */
  base: <TableRecord extends object = RecordType>(
    table: string,
    options?: HolySheetsBaseOptions
  ) => HolySheetsTable<TableRecord>
  defineSchema: (schema: RecordSchema<RecordType>) => this
  getHeaders: () => Promise<HeaderColumn[]>
  /**
   * Adds a sheet (tab) to the spreadsheet, with a header row when `headers`
   * is given. The instance keeps pointing at the sheet it was on: call
   * `base(name)` to work with the new one. Rejects with
   * `SheetAlreadyExistsError` when the spreadsheet has a sheet with that name.
   */
  createSheet: (
    name: string,
    options?: CreateSheetOptions
  ) => Promise<CreatedSheet>
}

/**
 * A publicly shared sheet, read without credentials:
 * `HolySheets.public({ spreadsheetId }).base<Product>('Products')`.
 */
export interface HolySheetsPublicTable<
  RecordType extends object = AnyRecord
> extends PublicFindOperations<RecordType> {
  sheet: string
  spreadsheetId: string
  headerRow: number
  skipSheetValidation: boolean
  schema?: RecordSchema<RecordType>
  /**
   * Points this instance at a sheet and returns it, typed with the sheet's
   * record. The instance itself changes: use one instance per sheet.
   */
  base: <TableRecord extends object = RecordType>(
    table: string,
    options?: HolySheetsPublicBaseOptions
  ) => HolySheetsPublicTable<TableRecord>
  defineSchema: (schema: RecordSchema<RecordType>) => this
  getHeaders: () => Promise<HeaderColumn[]>
}

export interface HolySheetsConstructor {
  new <RecordType extends object = AnyRecord>(
    credentials: HolySheetsCredentials
  ): HolySheetsTable<RecordType>
  /** Reader for a publicly shared spreadsheet. Needs no credentials. */
  public: <RecordType extends object = AnyRecord>(
    credentials: HolySheetsPublicCredentials
  ) => HolySheetsPublicTable<RecordType>
  /**
   * Creates a spreadsheet file, with its sheets and their header rows, in the
   * Drive of the account `auth` belongs to.
   */
  createSpreadsheet: (
    options: CreateSpreadsheetOptions
  ) => Promise<CreatedSpreadsheet>
  /**
   * Credentials of the person who ran `holysheets login` on this machine, to
   * pass as `auth`.
   */
  userAuth: (options?: UserAuthOptions) => Auth.OAuth2Client
}
