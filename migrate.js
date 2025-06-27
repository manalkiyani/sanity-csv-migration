import { htmlToBlocks } from '@portabletext/block-tools'
import csv from 'csv-parser'
import fs from 'fs'
import { JSDOM } from 'jsdom'
import sanityImport from '@sanity/import'
import { v4 as uuid } from 'uuid'
import { writeClient } from './lib/client.js'
import { defaultSchema } from './schemas/block-content-type.js'

const thumbanilBaseUrl = 'https://sarmaaya-images.s3.amazonaws.com/img/blog'
const authorRef = '7590dcae-0baf-4dae-ba31-baee3079a8a7'
const csvHeaders = ['title', 'thumbnail', 'subTitle', 'body', 'tags', 'publishedAt']

// Function to generate slug from the title
function generateSlug(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

async function uploadImage(url) {
  console.log('uploading....')
  if (!url || !url.startsWith('https://')) return null
  try {
    const response = await fetch(url)

    const arrayBuffer = await response.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const asset = await writeClient.assets.upload('image', buffer, {
      filename: url.split('/').pop(),
    })
    return asset._id
  } catch (error) {
    console.error('Error uploading image:', error.message)
    return null
  }
}
function convertHTMLSync(source, fieldName, processImage = false) {
  if (!source) return null
  const blockContentType = defaultSchema
    .get('article')
    .fields.find((field) => field.name === fieldName).type

  return htmlToBlocks(source, blockContentType, {
    parseHtml: (htmlString) => new JSDOM(htmlString).window.document,

    rules: [
      {
        deserialize(el, next, block) {
          if (processImage && el.tagName && el.tagName.toLowerCase() === 'img') {
            // Capture src and alt from the img tag
            const src = el.getAttribute('src')
            const alt = el.getAttribute('alt') || ''

            return block({
              _type: 'image',
              asset: {
                _type: 'reference',
                _ref: src, // src as a temporary placeholder
              },
              caption: alt,
            })
          }
          if (el.tagName && el.tagName.toLowerCase() === 'table') {
            const rows = []
            const tableRows = el.querySelectorAll('tr')
            const caption = el.querySelector('caption')?.textContent || ''

            tableRows.forEach((tr) => {
              const cells = []
              const tableCells = tr.querySelectorAll('td, th')

              tableCells.forEach((cell) => {
                cells.push(cell.textContent)
              })

              if (cells.length > 0) {
                rows.push({
                  _type: 'tableRow',
                  cells: cells,
                  _key: uuid(),
                })
              }
            })

            return block({
              _type: 'table',
              rows: rows,

              _key: uuid(),
            })
          }
          // Process other tags as normal
          return undefined
        },
      },
    ],
  })
}

async function htmlToPortableText(html) {
  if (!html || html.trim() === '') {
    return []
  }

  try {
    console.log('Converting HTML to Portable Text...')

    const blockContentType = defaultSchema
      .get('article')
      .fields.find((field) => field.name === 'body').type

    if (!blockContentType) {
      throw new Error('blockContent type not found in schema')
    }

    const blocks = convertHTMLSync(html, 'body', true)

    await Promise.all(
      blocks.map(async (block) => {
        if (block._type === 'image' && block.asset._ref) {
          const uploadedImageId = await uploadImage(block.asset._ref)
          block.asset._ref = uploadedImageId || block.asset._ref
        }
      })
    )
    console.log('Conversion successful')
    return blocks
  } catch (error) {
    console.warn(`Failed to convert HTML to Portable Text: ${error.message}`)
    return [
      {
        _type: 'block',
        _key: uuid(),
        style: 'normal',
        markDefs: [],
        children: [
          {
            _type: 'span',
            _key: uuid(),
            text: html.replace(/<[^>]*>/g, ''),
            marks: [],
          },
        ],
      },
    ]
  }
}

// Function to convert JSON data to Sanity documents
const jsonToSanityDoc = async (articles) => {
  const documents = []

  for (let i = 0; i < articles.length - 104; i++) {
    const article = articles[i]

    const thumbnailUrl = `${thumbanilBaseUrl}/${article.thumbnail}`
    const portableTextBody = await htmlToPortableText(article.body)
    const document = {
      _id: uuid(),
      _type: 'article',
      title: article.title,
      slug: {
        _type: 'slug',
        current: generateSlug(article.title),
      },
      subTitle: article.subTitle,
      author: {
        _ref: authorRef,
        _type: 'reference',
      },
      thumbnail: thumbnailUrl,
      body: portableTextBody,
      publishedAt: new Date(article.publishedAt).toISOString(),
    }

    documents.push(document)
  }

  // Import all documents at once
  try {
    const result = await sanityImport(documents, {
      client: writeClient,
      operation: 'create',
    })

    console.log(`Successfully imported ${result.numDocs} documents`)
    if (result.warnings && result.warnings.length > 0) {
      console.warn('Warnings:', result.warnings)
    }
  } catch (error) {
    console.error('Import failed:', error.message)
  }
}

// Function to convert CSV to JSON and call jsonToSanityDoc for processing
export async function csvToJson(filePath) {
  const articles = []

  return new Promise((resolve, reject) => {
    fs.createReadStream(filePath)
      .pipe(csv(csvHeaders))
      .on('data', (row) => {
        articles.push(row)
      })
      .on('end', async () => {
        console.log(`Processing ${articles.length} articles....`)
        try {
          await jsonToSanityDoc(articles)
          resolve(articles)
        } catch (error) {
          reject(error)
        }
      })
      .on('error', (error) => {
        reject(error)
      })
  })
}

// Main execution
async function main() {
  const csvFilePath = process.argv[2]

  if (!csvFilePath) {
    console.error('Please provide a CSV file path as an argument')
    console.error('Usage: node migrate.js path/to/your/file.csv')
    process.exit(1)
  }

  if (!fs.existsSync(csvFilePath)) {
    console.error(`File not found: ${csvFilePath}`)
    process.exit(1)
  }

  try {
    await csvToJson(csvFilePath)
    console.log('Migration completed successfully!')
  } catch (error) {
    console.error('Migration failed:', error)
    process.exit(1)
  }
}

main()
