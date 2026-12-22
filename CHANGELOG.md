# [2.6.0](https://github.com/holy-sheets/holysheets/compare/v2.5.3...v2.6.0) (2026-12-22)


### Features

* add createSheet to create a sheet with its header row ([83bfb76](https://github.com/holy-sheets/holysheets/commit/83bfb7661bfd535820fd52bfc2c23dfcbae8dc17)), closes [#17](https://github.com/holy-sheets/holysheets/issues/17)

## [2.5.3](https://github.com/holy-sheets/holysheets/compare/v2.5.2...v2.5.3) (2026-12-22)


### Bug Fixes

* **public-read:** reject where columns that are not in the sheet ([8184d5f](https://github.com/holy-sheets/holysheets/commit/8184d5ffe08e7b135400a90dcc157544b408ab5d))
* **types:** declare the operation methods on tables ([953ccf8](https://github.com/holy-sheets/holysheets/commit/953ccf86f35f42ad12004f90576417d2a6324219))

## [2.5.2](https://github.com/holy-sheets/holysheets/compare/v2.5.1...v2.5.2) (2026-12-22)


### Bug Fixes

* **public-read:** build safe, typed visualization queries ([238757a](https://github.com/holy-sheets/holysheets/commit/238757ac08c24d1c1d8c853a0426bba9b1d87916))
* target the right rows and spreadsheet in authenticated operations ([5306d6d](https://github.com/holy-sheets/holysheets/commit/5306d6dc3bdc48c2080fd46dca024c54663a6db9))

## [2.5.1](https://github.com/holy-sheets/holysheets/compare/v2.5.0...v2.5.1) (2026-04-04)


### Bug Fixes

* **cli:** update schema to allow nullable fields in example commands ([08c8553](https://github.com/holy-sheets/holysheets/commit/08c85539d8f7de0a8d6a9df59d6e9e3ea772a4cc))

# [2.5.0](https://github.com/holy-sheets/holysheets/compare/v2.4.0...v2.5.0) (2026-04-03)


### Bug Fixes

* **public-read:** add skip sheet validation escape hatch ([3dd4c23](https://github.com/holy-sheets/holysheets/commit/3dd4c23ca0ae1485326c4372365541cbd34e50c1))


### Features

* **cli:** expand read operations and harden flag handling ([b40abbd](https://github.com/holy-sheets/holysheets/commit/b40abbdf396f993b759a4ab4b013270641a83ed8))

# [2.4.0](https://github.com/holy-sheets/holysheets/compare/v2.3.1...v2.4.0) (2026-04-03)


### Features

* **cli:** add public read CLI for google sheets ([0897036](https://github.com/holy-sheets/holysheets/commit/08970364ef71c67437644ee3379ab968988b2538))

## [2.3.1](https://github.com/holy-sheets/holysheets/compare/v2.3.0...v2.3.1) (2026-04-02)


### Bug Fixes

* rollback lodash-es override to 4.17.23 to restore semantic-release ([9795c1c](https://github.com/holy-sheets/holysheets/commit/9795c1c70a12b64b18a5a8848c9743a4280e5054))
* update lodash-es to 4.18.0 for dependabot alerts [#68](https://github.com/holy-sheets/holysheets/issues/68) and [#69](https://github.com/holy-sheets/holysheets/issues/69) ([2d9a918](https://github.com/holy-sheets/holysheets/commit/2d9a9180bd53342ca75b94fb510ca2ecbe0574c4))

# [2.3.0](https://github.com/holy-sheets/holysheets/compare/v2.2.2...v2.3.0) (2026-03-31)


### Features

* add public read-only mode via Google Visualization API ([b171dbe](https://github.com/holy-sheets/holysheets/commit/b171dbe842dec6ea9777003dd9baaf691882c3bc)), closes [#27](https://github.com/holy-sheets/holysheets/issues/27)

## [2.2.2](https://github.com/holy-sheets/holysheets/compare/v2.2.1...v2.2.2) (2026-03-31)


### Bug Fixes

* **ci:** stabilize npm trusted publishing in release workflow ([78d3159](https://github.com/holy-sheets/holysheets/commit/78d3159adde50b7d551dd84051e3ce9d76f6911e))

## [2.2.1](https://github.com/holy-sheets/holysheets/compare/v2.2.0...v2.2.1) (2026-03-31)


### Bug Fixes

* **ci:** use trusted publishing auth flow for npm release ([2be2617](https://github.com/holy-sheets/holysheets/commit/2be2617f3730b90290ed752bb79b6d55d372328c))

# [2.2.0](https://github.com/holy-sheets/holysheets/compare/v2.1.0...v2.2.0) (2026-03-31)


### Features

* implement delete/update operations with Template Method refactor ([#26](https://github.com/holy-sheets/holysheets/issues/26)) ([dcda0e5](https://github.com/holy-sheets/holysheets/commit/dcda0e5565ef9e3fd7ea5bbbb70f5af7c23d619a)), closes [#24](https://github.com/holy-sheets/holysheets/issues/24) [#25](https://github.com/holy-sheets/holysheets/issues/25)

# [2.1.0](https://github.com/holy-sheets/holysheets/compare/v2.0.0...v2.1.0) (2024-12-29)


### Bug Fixes

* update findAll function to handle headers and data more robustly ([3581c28](https://github.com/holy-sheets/holysheets/commit/3581c283778b7959b54dfee069c07fc315b710e7))


### Features

* add findAll function to retrieve all records from a specified sheet [#12](https://github.com/holy-sheets/holysheets/issues/12) ([759a974](https://github.com/holy-sheets/holysheets/commit/759a974818bc018c917e91e2ec8d1fa9bf9b7d93))
* add includeEmptyRows option to findAll function ([29bfec3](https://github.com/holy-sheets/holysheets/commit/29bfec32666df5142536bec9bc7c065eedcd4ce8))
* enhance findAll function to optionally include empty rows in results [#12](https://github.com/holy-sheets/holysheets/issues/12) ([2c21398](https://github.com/holy-sheets/holysheets/commit/2c213987844849125f2d6bb89856b460cfefe7a2))

# [2.0.0](https://github.com/holy-sheets/holy-sheets/compare/v1.1.0...v2.0.0) (2024-12-08)

## Breaking Changes

- **Authentication:** Authentication method with credentials has been updated. ([5bc4510](https://github.com/holy-sheets/holy-sheets/commit/5bc4510), [34b2a11](https://github.com/holy-sheets/holy-sheets/commit/34b2a11))

## Features

- Implement result sanitization for CRUD operations and add `getSheetId` method [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([8a60d1e](https://github.com/holy-sheets/holy-sheets/commit/8a60d1edcd812fc7a1829de47f384c454c08acd0))
- Add optional configs parameter to CRUD operations for enhanced flexibility [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([adb31f4](https://github.com/holy-sheets/holy-sheets/commit/adb31f4b84213968481a907fd69b10f976afebfb))
- Skip tests for fetching, clearing, and deleting multiple records [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([2733e57](https://github.com/holy-sheets/holy-sheets/commit/2733e57135516d9d4d8d694efbf978639ac30191))
- Add validation to ensure row is a number before deletion [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([29b105d](https://github.com/holy-sheets/holy-sheets/commit/29b105d09175cb13ff6c3c00389f2c368fe0422a))
- Add support for optional metadata and improve error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([f82dee4](https://github.com/holy-sheets/holy-sheets/commit/f82dee442b2f4682852052a720250f34ef7152e6))
- Enhance `updateMany` function to support optional metadata and improve error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([44032f2](https://github.com/holy-sheets/holy-sheets/commit/44032f299543c4a444c67cbc731c06632fcf1c74))
- Enhance `insert` function to support optional metadata and improve error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([6723bf3](https://github.com/holy-sheets/holy-sheets/commit/6723bf3aa6efb015c934765106374d12ee7fb013))
- Enhance `deleteMany` function to support optional metadata and improve error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([f6d6ff3](https://github.com/holy-sheets/holy-sheets/commit/f6d6ff3ee90374183f4f9e2845ef96a537d80a72))
- Enhance `clearMany` function to support optional metadata and improve error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([8b2e0ce](https://github.com/holy-sheets/holy-sheets/commit/8b2e0ce51ed142998498f1608f8ab9e79e337828))
- Enhance `findMany` function to include metadata in results and update tests accordingly [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([dc6d69a](https://github.com/holy-sheets/holy-sheets/commit/dc6d69a678660f30ce6bdae9fca259dcf84bdd14))
- Enhance `deleteFirst` function with optional metadata support and improved error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([8ed0e15](https://github.com/holy-sheets/holy-sheets/commit/8ed0e1517bcd63f12c7ed617d9755d709f9ad5ab))
- Enhance `clearFirst` function with optional metadata support and improved error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([8958314](https://github.com/holy-sheets/holy-sheets/commit/8958314b0e619e602b6f7b57db2158938e9a45a6))
- Enhance `updateFirst` function with optional metadata support and improved error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([57e1dee](https://github.com/holy-sheets/holy-sheets/commit/57e1deef02c6611f7f690926e336bead02191a45))
- Enhance `findFirst` function with metadata support and improved error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([a250462](https://github.com/holy-sheets/holy-sheets/commit/a250462a44d38c9ef7983132b696acdd20680b90))
- Add OperationError and NotFoundError classes, and `IMetadataService` interface for operation metadata management [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([c25d237](https://github.com/holy-sheets/holy-sheets/commit/c25d237d17456de110cda50869c09aaa2233b837))
- Streamline authentication by using auth parameter directly ([d9843f8](https://github.com/holy-sheets/holy-sheets/commit/d9843f8617ad2027e9bb1efbc46c67c63c93d766)), closes [#5](https://github.com/holy-sheets/holy-sheets/issues/5)
- Add use example for OAuth ([f07ad7b](https://github.com/holy-sheets/holy-sheets/commit/f07ad7b2daa984d2d2bfffd242da595e51d8d069)), closes [#5](https://github.com/holy-sheets/holy-sheets/issues/5)
- Add JWT authentication example and environment configuration ([b63e481](https://github.com/holy-sheets/holy-sheets/commit/b63e4819bf72dfb6c7f91b5fe437219d8b60809e)), closes [#5](https://github.com/holy-sheets/holy-sheets/issues/5)

## Bug Fixes

- **update:** uses spreadsheets.values.update to update data for `updateFirst` and `updateMany` [#7](https://github.com/holy-sheets/holy-sheets/issues/7) ([c93fb6e](https://github.com/holy-sheets/holy-sheets/commit/c93fb6e5802c5d340347dc8a5360667410ba40b3))

# [1.1.0](https://github.com/holy-sheets/holy-sheets/compare/v1.0.6...v1.1.0) (2024-12-08)

### Bug Fixes

- **update:** uses spreadsheets.values.update to update data for updateFirst and updateMany [#7](https://github.com/holy-sheets/holy-sheets/issues/7) ([c93fb6e](https://github.com/holy-sheets/holy-sheets/commit/c93fb6e5802c5d340347dc8a5360667410ba40b3))

### Features

- add JWT authentication example and environment configuration ([b63e481](https://github.com/holy-sheets/holy-sheets/commit/b63e4819bf72dfb6c7f91b5fe437219d8b60809e)), closes [#5](https://github.com/holy-sheets/holy-sheets/issues/5)
- add optional configs parameter to CRUD operations for enhanced flexibility [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([adb31f4](https://github.com/holy-sheets/holy-sheets/commit/adb31f4b84213968481a907fd69b10f976afebfb))
- add use example for OAuth ([f07ad7b](https://github.com/holy-sheets/holy-sheets/commit/f07ad7b2daa984d2d2bfffd242da595e51d8d069)), closes [#5](https://github.com/holy-sheets/holy-sheets/issues/5)
- **clearFirst:** enhance clearFirst function with optional metadata support and improved error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([8958314](https://github.com/holy-sheets/holy-sheets/commit/8958314b0e619e602b6f7b57db2158938e9a45a6))
- **clearMany:** enhance clearMany function to support optional metadata and improve error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([8b2e0ce](https://github.com/holy-sheets/holy-sheets/commit/8b2e0ce51ed142998498f1608f8ab9e79e337828))
- **deleteFirst:** add validation to ensure row is a number before deletion [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([29b105d](https://github.com/holy-sheets/holy-sheets/commit/29b105d09175cb13ff6c3c00389f2c368fe0422a))
- **deleteFirst:** enhance deleteFirst function with optional metadata support and improved error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([8ed0e15](https://github.com/holy-sheets/holy-sheets/commit/8ed0e1517bcd63f12c7ed617d9755d709f9ad5ab))
- **deleteMany:** enhance deleteMany function to support optional metadata and improve error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([f6d6ff3](https://github.com/holy-sheets/holy-sheets/commit/f6d6ff3ee90374183f4f9e2845ef96a537d80a72))
- **findFirst:** enhance findFirst function with metadata support and improved error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([a250462](https://github.com/holy-sheets/holy-sheets/commit/a250462a44d38c9ef7983132b696acdd20680b90))
- **findMany:** enhance findMany function to include metadata in results and update tests accordingly [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([dc6d69a](https://github.com/holy-sheets/holy-sheets/commit/dc6d69a678660f30ce6bdae9fca259dcf84bdd14))
- **getSheetId:** add support for optional metadata and improve error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([f82dee4](https://github.com/holy-sheets/holy-sheets/commit/f82dee442b2f4682852052a720250f34ef7152e6))
- **holysheets main class:** streamline authentication by using auth parameter directly ([d9843f8](https://github.com/holy-sheets/holy-sheets/commit/d9843f8617ad2027e9bb1efbc46c67c63c93d766)), closes [#5](https://github.com/holy-sheets/holy-sheets/issues/5)
- implement result sanitization for CRUD operations and add getSheetId method [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([8a60d1e](https://github.com/holy-sheets/holy-sheets/commit/8a60d1edcd812fc7a1829de47f384c454c08acd0))
- **insert:** enhance insert function to support optional metadata and improve error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([6723bf3](https://github.com/holy-sheets/holy-sheets/commit/6723bf3aa6efb015c934765106374d12ee7fb013))
- **metadata:** add OperationError and NotFoundError classes, and IMetadataService interface for operation metadata management [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([c25d237](https://github.com/holy-sheets/holy-sheets/commit/c25d237d17456de110cda50869c09aaa2233b837))
- **tests:** skip tests for fetching, clearing, and deleting multiple records [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([2733e57](https://github.com/holy-sheets/holy-sheets/commit/2733e57135516d9d4d8d694efbf978639ac30191))
- **updateFirst:** enhance updateFirst function with optional metadata support and improved error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([57e1dee](https://github.com/holy-sheets/holy-sheets/commit/57e1deef02c6611f7f690926e336bead02191a45))
- **updateMany:** enhance updateMany function to support optional metadata and improve error handling [#10](https://github.com/holy-sheets/holy-sheets/issues/10) ([44032f2](https://github.com/holy-sheets/holy-sheets/commit/44032f299543c4a444c67cbc731c06632fcf1c74))
