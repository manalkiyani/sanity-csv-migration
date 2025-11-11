import { writeClient } from './lib/client.js'

async function main() {
  writeClient
    .delete({
      query: '*[_type == "article" && title == "ewqw"]',
    })
    .then(console.log)
    .catch(console.error)
}
main()
