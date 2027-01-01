import { HolySheetsBase } from '@/mixins/HolySheetsBase/HolySheetsBase'
import { WithFindOperations } from '@/mixins/WithFindOperations/WithFindOperations'
import { WithInsertOperations } from '@/mixins/WithInsertOperations/WithInsertOperations'
import { WithClearOperations } from '@/mixins/WithClearOperations/WithClearOperations'
import { WithDeleteOperations } from '@/mixins/WithDeleteOperations/WithDeleteOperations'
import { WithUpdateOperations } from '@/mixins/WithUpdateOperations/WithUpdateOperations'
import { composeMixins } from '@/mixins/composeMixins/composeMixins'
import { DataTypes } from '@/types/RecordSchema.types'
import {
  HolySheetsPublicBase,
  HolySheetsPublicCredentials
} from '@/mixins/HolySheetsPublicBase/HolySheetsPublicBase'
import { WithPublicFindOperations } from '@/mixins/WithPublicFindOperations/WithPublicFindOperations'
import type {
  HolySheetsConstructor,
  HolySheetsPublicTable,
  HolySheetsTable
} from '@/types/HolySheetsTable.types'
import type { HolySheetsCredentials } from '@/services/google-sheets/types/credentials.type'
import type { RecordSchema } from '@/types/RecordSchema.types'
import type {
  CreatedSheet,
  CreateSheetOptions
} from '@/types/CreateSheet.types'
import type {
  CreatedSpreadsheet,
  CreateSpreadsheetOptions,
  CreateSpreadsheetSheet
} from '@/types/CreateSpreadsheet.types'
import type {
  WhereClause,
  WhereCondition
} from '@/services/where/types/where.types'
import { createSpreadsheet } from '@/services/google-sheets/createSpreadsheet'
import { userAuth } from '@/auth/userAuth'
import type { UserAuthOptions } from '@/auth/userAuth'

const HolySheetsComposed = composeMixins(
  HolySheetsBase,
  WithFindOperations,
  WithInsertOperations,
  WithClearOperations,
  WithDeleteOperations,
  WithUpdateOperations
)

const HolySheetsPublicComposed = composeMixins(
  HolySheetsPublicBase,
  WithPublicFindOperations
)

// The mixins add the operations at runtime, which the type of the composed
// class cannot express. Each mixin implements one of the interfaces that
// HolySheetsTable and HolySheetsPublicTable are made of, so the declared
// methods and the real ones are checked against each other where they are
// written.
const HolySheets = Object.assign(HolySheetsComposed, {
  public: (credentials: HolySheetsPublicCredentials) =>
    new HolySheetsPublicComposed(credentials),
  createSpreadsheet: (options: CreateSpreadsheetOptions) =>
    createSpreadsheet(options),
  userAuth
}) as unknown as HolySheetsConstructor

export default HolySheets
export { DataTypes }
export type {
  CreatedSheet,
  CreatedSpreadsheet,
  CreateSheetOptions,
  CreateSpreadsheetOptions,
  CreateSpreadsheetSheet,
  HolySheetsCredentials,
  HolySheetsPublicCredentials,
  HolySheetsPublicTable,
  HolySheetsTable,
  RecordSchema,
  UserAuthOptions,
  WhereClause,
  WhereCondition
}
