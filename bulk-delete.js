import { writeClient } from './lib/client.js'

async function main() {
  writeClient
    .delete({ query: '*[_type == "article"][0...999]' })
    .then(console.log)
    .catch(console.error)
}
main()
