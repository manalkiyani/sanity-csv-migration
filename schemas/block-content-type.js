import { Schema } from '@sanity/schema'

export const defaultSchema = Schema.compile({
  name: 'schema',
  types: [
    {
      type: 'document',
      name: 'article',
      title: 'Article',
      fields: [
        {
          name: 'title',
          type: 'string',
        },
        {
          name: 'slug',
          type: 'slug',
        },
        {
          name: 'subTitle',
          type: 'string',
        },
        {
          name: 'author',
          type: 'reference',
          to: { type: 'author' },
        },
        {
          name: 'thumbnail',
          type: 'url',
        },
        {
          name: 'categories',
          type: 'array',
          of: [{ type: 'reference', to: { type: 'category' } }],
        },
        {
          name: 'publishedAt',
          type: 'datetime',
        },
        {
          name: 'body',
          type: 'array',
          of: [
            {
              type: 'block',
              styles: [
                { title: 'Normal', value: 'normal' },
                { title: 'H1', value: 'h1' },
                { title: 'H2', value: 'h2' },
                { title: 'H3', value: 'h3' },
                { title: 'H4', value: 'h4' },
                { title: 'H5', value: 'h5' },
                { title: 'H6', value: 'h6' },
                { title: 'Quote', value: 'blockquote' },
              ],
              lists: [
                { title: 'Bullet', value: 'bullet' },
                { title: 'Numbered', value: 'number' },
              ],
              marks: {
                decorators: [
                  { title: 'Strong', value: 'strong' },
                  { title: 'Emphasis', value: 'em' },
                ],
                annotations: [
                  {
                    title: 'URL',
                    name: 'link',
                    type: 'object',
                    fields: [
                      {
                        title: 'URL',
                        name: 'href',
                        type: 'url',
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    },

    {
      type: 'object',
      name: 'slug',
      fields: [
        {
          name: 'current',
          type: 'string',
        },
      ],
    },
    {
      type: 'object',
      name: 'reference',
      fields: [
        {
          name: '_ref',
          type: 'string',
        },
      ],
    },
  ],
})
