import { htmlToBlocks } from '@portabletext/block-tools'
import { JSDOM } from 'jsdom'
import sanityImport from '@sanity/import'
import { v4 as uuid } from 'uuid'
import { writeClient } from './lib/client.js'
import { defaultSchema } from './schemas/block-content-type.js'
import { fetchCategories } from './fetch-categories.js'
import { readFile } from 'fs/promises'
import https from 'https'
import url from 'url'
const articles = JSON.parse(await readFile(new URL('./articles.json', import.meta.url)))

const thumbanilBaseUrl = 'https://sarmaaya-images.s3.amazonaws.com/img/blog'
const authorRef = '7590dcae-0baf-4dae-ba31-baee3079a8a7'

function validImage(imageUrl, callback) {
  const parsedUrl = url.parse(imageUrl)
  const options = {
    host: parsedUrl.hostname,
    port: 443,
    path: parsedUrl.path,
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; ImageChecker/1.0)',
    },
  }
  const req = https.request(options, function (res) {
    if (res.statusCode === 200) {
      // console.log(res.statusCode)
      callback(true)
    } else {
      callback(false)
    }
  })

  req.on('error', function (error) {
    console.log(error)
    callback(false)
  })
  req.end()
}
// Function to generate slug from the title
function generateSlug(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

async function uploadImage(url, pageTitle) {
  if (!url || !url.startsWith('https://')) return null
  try {
    console.log('uploading..')
    const response = await fetch(url)

    const arrayBuffer = await response.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const asset = await writeClient.assets.upload('image', buffer, {
      filename: url.split('/').pop(),
    })
    return asset._id
  } catch (error) {
    console.error('Error uploading image:', error.message, ' ', pageTitle)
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

            //check if image exists
            return block({
              _type: 'image',
              asset: {
                _type: 'reference',
                _ref: src,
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

async function htmlToPortableText(html, pageTitle) {
  if (!html || html.trim() === '') {
    return []
  }

  try {
    const blockContentType = defaultSchema
      .get('article')
      .fields.find((field) => field.name === 'body').type

    if (!blockContentType) {
      throw new Error('blockContent type not found in schema')
    }

    const validBlocks = []
    const blocks = convertHTMLSync(html, 'body', true)

    await Promise.all(
      blocks.map(async (block) => {
        if (block._type === 'image' && block.asset._ref) {
          // Convert validImage callback to Promise
          const isValid = await new Promise((resolve) => {
            validImage(block.asset._ref, resolve)
          })

          if (isValid) {
            const uploadedImageId = await uploadImage(block.asset._ref, pageTitle)
            console.log('uploadedImageId', uploadedImageId)
            block.asset._ref = uploadedImageId || block.asset._ref
            validBlocks.push(block) // Keep valid blocks
          } else {
            console.log('isvalid', isValid)
          }
          // Invalid blocks are automatically excluded
        } else {
          validBlocks.push(block) // Keep non-image blocks
        }
      })
    )

    return validBlocks // Return validBlocks, not blocks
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

function getCategoryId(category, categories) {
  return categories.find((cat) => cat.slug.current === category)?._id || ''
}

// Function to convert JSON data to Sanity documents
const jsonToSanityDoc = async (articles) => {
  const categories = await fetchCategories()
  const documents = []
  //14
  for (let i = 0; i < articles.length; i++) {
    const article = articles[i]

    const thumbnailUrl = article.page_photo && `${thumbanilBaseUrl}/${article.page_photo}`
    const portableTextBody = await htmlToPortableText(article.page_description, article.page_title)
    if (thumbnailUrl !== '') {
      const categoryRef = getCategoryId(article.category_title, categories)
      const document = {
        _id: uuid(),
        _type: 'article',
        title: article.page_title,
        slug: {
          _type: 'slug',
          current: generateSlug(article.page_title),
        },
        subTitle: article.page_short_desc,
        categories: [{ _key: uuid(), _type: 'reference', _ref: categoryRef }],
        author: {
          _ref: authorRef,
          _type: 'reference',
        },
        ...(article.page_photo && { thumbnail: thumbnailUrl }),
        body: portableTextBody,
        publishedAt: new Date(article.update_time_stamp),
      }

      documents.push(document)
    }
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

  // return new Promise((resolve, reject) => {
  //   fs.createReadStream(filePath)
  //     .pipe(csv(csvHeaders))
  //     .on('data', (row) => {
  //       articles.push(row)
  //     })
  //     .on('end', async () => {
  //       console.log(`Processing ${articles.length} articles....`)
  // try {
  //   await jsonToSanityDoc(articles)
  //   resolve(articles)
  // } catch (error) {
  //   reject(error)
  // }
  // })
  // .on('error', (error) => {
  //   reject(error)
  // })
  // })
}

// Main execution
async function main() {
  // const csvFilePath = process.argv[2]

  // if (!csvFilePath) {
  //   console.error('Please provide a CSV file path as an argument')
  //   console.error('Usage: node migrate.js path/to/your/file.csv')
  //   process.exit(1)
  // }

  // if (!fs.existsSync(csvFilePath)) {
  //   console.error(`File not found: ${csvFilePath}`)
  //   process.exit(1)
  // }

  try {
    // checkImage('https://sarmaaya.pk/img/blog/net-worth.jpg', function (isValid) {
    //   if (isValid) {
    //     console.log('Image block created')
    //   } else {
    //     console.log('Image is invalid, skipping')
    //   }
    // })
    await jsonToSanityDoc(articles)
    // for (let i = 0; i < articles.length; i++) {}
  } catch (error) {
    console.error('Migration failed:', error)
  }
}

main()
