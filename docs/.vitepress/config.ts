import { defineConfig } from 'vitepress'

export default defineConfig({
  title: 'HolySheets!',
  description: 'Documentation for HolySheets!',
  themeConfig: {
    logo: '/logo.svg',
    search: {
      provider: 'local'
    },
    sidebar: {
      '/en/': [
        {
          text: 'Introduction',
          link: '/en/introduction'
        },
        {
          text: 'Quickstart',
          link: '/en/quickstart'
        },
        {
          text: 'Concepts',
          items: [
            { text: 'Sheets Basics', link: '/en/concepts/sheets-basics' },
            { text: 'Data Operations', link: '/en/concepts/data-operations' },
            { text: 'Where Filters', link: '/en/concepts/where-filters' }
          ]
        },
        {
          text: 'Authentication',
          link: '/en/authentication/authentication',
          items: [
            {
              text: 'OAuth2',
              link: '/en/authentication/oauth2'
            },
            {
              text: 'JWT',
              link: '/en/authentication/jwt'
            }
          ]
        },
        {
          text: 'CLI',
          items: [
            { text: 'Overview', link: '/en/cli/overview' },
            { text: 'Complete Guide', link: '/en/cli/complete-guide' },
            { text: 'Commands', link: '/en/cli/commands' },
            { text: 'Configuration', link: '/en/cli/configuration' },
            { text: 'Schema', link: '/en/cli/schema' },
            { text: 'Filters & Select', link: '/en/cli/filters-and-select' },
            { text: 'Output', link: '/en/cli/output' },
            { text: 'Login', link: '/en/cli/login' }
          ]
        },
        {
          text: 'Guides',
          items: [
            { text: 'Public Mode', link: '/en/guides/public-mode' },
            {
              text: 'Creating Spreadsheets',
              link: '/en/guides/creating-spreadsheets'
            },
            { text: 'Creating Sheets', link: '/en/guides/creating-sheets' },
            { text: 'Inserting Data', link: '/en/guides/inserting-data' },
            { text: 'Finding Data', link: '/en/guides/finding-data' },
            { text: 'Updating Data', link: '/en/guides/updating-data' },
            { text: 'Deleting Data', link: '/en/guides/deleting-data' },
            { text: 'Clearing Data', link: '/en/guides/clearing-data' }
          ]
        },
        {
          text: 'Examples',
          items: [
            { text: 'Basic Queries', link: '/en/examples/basic-queries' },
            { text: 'Advanced Queries', link: '/en/examples/advanced-queries' }
          ]
        },
        {
          text: 'Reference',
          items: [
            { text: 'Error Handling', link: '/en/reference/error-handling' },
            { text: 'Types', link: '/en/reference/types' }
          ]
        },
        {
          text: 'Configuration',
          link: '/en/configuration'
        },
        {
          text: 'Changelog',
          link: '/en/changelog'
        }
      ]
    },
    editLink: {
      pattern: 'https://github.com/holy-sheets/holysheets/edit/main/docs/:path',
      text: 'Edit this page on GitHub'
    },
    socialLinks: [
      { icon: 'github', link: 'https://github.com/holy-sheets/holysheets' }
    ],
    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2024-present Teles'
    }
  }
})
