// Helper script to check your existing categories
import { writeClient } from './lib/client.js'

export async function fetchCategories() {
  try {
    const categories = await writeClient.fetch(`
     *[_type == "category"] {
        title,
        _id,
        slug
      }
    `)
    

    return categories
    
  } catch (error) {
    console.error('Failed to fetch categories:', error)
  }
}
