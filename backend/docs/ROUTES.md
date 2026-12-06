# Carte des routes de l'API

Généré automatiquement. Toutes les requêtes portent l'en-tête `X-Tenant: <slug>` (ou le domaine de la boutique). Documentation interactive : `/docs`.


## account/addresses

- `GET` `/account/addresses`
- `POST` `/account/addresses`
- `DELETE` `/account/addresses/:id`
- `PUT` `/account/addresses/:id`
- `POST` `/account/addresses/:id/default/:kind`

## account/appointments

- `GET` `/account/appointments`
- `GET` `/account/appointments/:id`
- `POST` `/account/appointments/:id/cancel`
- `POST` `/account/appointments/:id/reschedule`

## account/delete

- `POST` `/account/delete`

## account/export

- `GET` `/account/export`

## account/orders

- `GET` `/account/orders`
- `GET` `/account/orders/:id`
- `POST` `/account/orders/:id/cancel`
- `GET` `/account/orders/:id/invoices/:invoiceId`
- `POST` `/account/orders/:id/return`

## account/overview

- `GET` `/account/overview`

## account/preferences

- `GET` `/account/preferences`
- `PUT` `/account/preferences`

## account/profile

- `GET` `/account/profile`
- `PATCH` `/account/profile`

## account/wishlist

- `GET` `/account/wishlist`
- `DELETE` `/account/wishlist/:productId`
- `PUT` `/account/wishlist/:productId`
- `GET` `/account/wishlist/ids`

## admin/agenda

- `GET` `/admin/agenda`
- `POST` `/admin/agenda/appointments`
- `GET` `/admin/agenda/appointments/:id`
- `POST` `/admin/agenda/appointments/:id/cancel`
- `POST` `/admin/agenda/appointments/:id/confirm`
- `POST` `/admin/agenda/appointments/:id/decline`
- `PATCH` `/admin/agenda/appointments/:id/move`
- `PATCH` `/admin/agenda/appointments/:id/notes`
- `PATCH` `/admin/agenda/appointments/:id/status`
- `GET` `/admin/agenda/conflicts`
- `GET` `/admin/agenda/exceptions`
- `POST` `/admin/agenda/exceptions`
- `DELETE` `/admin/agenda/exceptions/:id`
- `GET` `/admin/agenda/rules`
- `PUT` `/admin/agenda/rules`
- `GET` `/admin/agenda/summary`

## admin/carriers

- `GET` `/admin/carriers`
- `POST` `/admin/carriers`
- `DELETE` `/admin/carriers/:id`
- `PATCH` `/admin/carriers/:id`

## admin/categories

- `GET` `/admin/categories`
- `POST` `/admin/categories`
- `DELETE` `/admin/categories/:id`
- `PATCH` `/admin/categories/:id`
- `PUT` `/admin/categories/reorder`

## admin/content

- `GET` `/admin/content/banners`
- `POST` `/admin/content/banners`
- `DELETE` `/admin/content/banners/:id`
- `PATCH` `/admin/content/banners/:id`
- `GET` `/admin/content/block-types`
- `GET` `/admin/content/faq`
- `POST` `/admin/content/faq`
- `DELETE` `/admin/content/faq/:id`
- `PATCH` `/admin/content/faq/:id`
- `PUT` `/admin/content/faq/reorder`
- `GET` `/admin/content/gallery`
- `POST` `/admin/content/gallery`
- `DELETE` `/admin/content/gallery/:id`
- `PATCH` `/admin/content/gallery/:id`
- `PUT` `/admin/content/gallery/reorder`
- `GET` `/admin/content/menus`
- `PUT` `/admin/content/menus/:key`
- `GET` `/admin/content/pages`
- `POST` `/admin/content/pages`
- `DELETE` `/admin/content/pages/:id`
- `GET` `/admin/content/pages/:id`
- `PATCH` `/admin/content/pages/:id`

## admin/customers

- `GET` `/admin/customers`
- `GET` `/admin/customers/:id`
- `PATCH` `/admin/customers/:id/notes`
- `GET` `/admin/customers/export`

## admin/dashboard

- `GET` `/admin/dashboard`
- `GET` `/admin/dashboard/activity`
- `GET` `/admin/dashboard/to-process`

## admin/email-templates

- `GET` `/admin/email-templates`
- `GET` `/admin/email-templates/:key`
- `PUT` `/admin/email-templates/:key`
- `POST` `/admin/email-templates/:key/preview`
- `POST` `/admin/email-templates/:key/reset`
- `POST` `/admin/email-templates/:key/test`
- `GET` `/admin/email-templates/logs`

## admin/media

- `GET` `/admin/media`
- `POST` `/admin/media`
- `DELETE` `/admin/media/:id`
- `GET` `/admin/media/:id`
- `PATCH` `/admin/media/:id`
- `PATCH` `/admin/media/:id/edits`
- `POST` `/admin/media/:id/remove-background`
- `POST` `/admin/media/:id/reset`
- `GET` `/admin/media/folders`

## admin/messages

- `GET` `/admin/messages`
- `DELETE` `/admin/messages/:id`
- `PATCH` `/admin/messages/:id/status`

## admin/newsletter

- `GET` `/admin/newsletter/subscribers`
- `DELETE` `/admin/newsletter/subscribers/:id`
- `GET` `/admin/newsletter/subscribers/export`

## admin/orders

- `GET` `/admin/orders`
- `GET` `/admin/orders/:id`
- `POST` `/admin/orders/:id/cancel`
- `GET` `/admin/orders/:id/invoices/:invoiceId`
- `PATCH` `/admin/orders/:id/note`
- `GET` `/admin/orders/:id/picking-slip`
- `POST` `/admin/orders/:id/refund`
- `POST` `/admin/orders/:id/shipments`
- `PATCH` `/admin/orders/:id/status`
- `GET` `/admin/orders/export.csv`
- `POST` `/admin/orders/mark-preparing`
- `GET` `/admin/orders/to-ship`

## admin/products

- `GET` `/admin/products`
- `POST` `/admin/products`
- `DELETE` `/admin/products/:id`
- `GET` `/admin/products/:id`
- `PATCH` `/admin/products/:id`
- `POST` `/admin/products/:id/duplicate`
- `PATCH` `/admin/products/bulk-status`
- `PUT` `/admin/products/reorder`

## admin/promo-codes

- `GET` `/admin/promo-codes`
- `POST` `/admin/promo-codes`
- `DELETE` `/admin/promo-codes/:id`
- `PATCH` `/admin/promo-codes/:id`

## admin/reviews

- `GET` `/admin/reviews`
- `DELETE` `/admin/reviews/:id`
- `PATCH` `/admin/reviews/:id`

## admin/services

- `GET` `/admin/services`
- `POST` `/admin/services`
- `DELETE` `/admin/services/:id`
- `GET` `/admin/services/:id`
- `PATCH` `/admin/services/:id`
- `PUT` `/admin/services/reorder`

## admin/settings

- `GET` `/admin/settings`
- `PATCH` `/admin/settings/:section`
- `POST` `/admin/settings/:section/reset`
- `PATCH` `/admin/settings/general`
- `PUT` `/admin/settings/modules`
- `GET` `/admin/settings/status`

## admin/shipments

- `DELETE` `/admin/shipments/:id`
- `PATCH` `/admin/shipments/:id`
- `POST` `/admin/shipments/:id/delivered`

## admin/shipping

- `DELETE` `/admin/shipping/rates/:id`
- `PATCH` `/admin/shipping/rates/:id`
- `GET` `/admin/shipping/zones`
- `POST` `/admin/shipping/zones`
- `DELETE` `/admin/shipping/zones/:id`
- `PATCH` `/admin/shipping/zones/:id`
- `POST` `/admin/shipping/zones/:id/rates`

## admin/team

- `GET` `/admin/team`
- `PATCH` `/admin/team/:id`
- `POST` `/admin/team/:id/resend-invitation`
- `POST` `/admin/team/invite`
- `GET` `/admin/team/permissions`

## admin/variants

- `POST` `/admin/variants/:id/stock`
- `GET` `/admin/variants/:id/stock-movements`

## auth

- `POST` `/auth/2fa/disable`
- `POST` `/auth/2fa/enable`
- `POST` `/auth/2fa/setup`
- `POST` `/auth/2fa/verify`
- `POST` `/auth/change-password`
- `POST` `/auth/forgot-password`
- `POST` `/auth/google`
- `POST` `/auth/login`
- `POST` `/auth/logout`
- `POST` `/auth/logout-all`
- `GET` `/auth/me`
- `POST` `/auth/refresh`
- `POST` `/auth/register`
- `POST` `/auth/resend-verification`
- `POST` `/auth/reset-password`
- `POST` `/auth/verify-email`

## booking

- `POST` `/booking/appointments`
- `POST` `/booking/appointments/:id/simulate-deposit`
- `GET` `/booking/availability`
- `GET` `/booking/ics/:id`
- `POST` `/booking/inspiration`
- `GET` `/booking/quote`
- `GET` `/booking/services`
- `GET` `/booking/services/:slug`
- `GET` `/booking/slots`
- `POST` `/booking/waitlist`

## cart

- `DELETE` `/cart`
- `GET` `/cart`
- `POST` `/cart/items`
- `DELETE` `/cart/items/:variantId`
- `PATCH` `/cart/items/:variantId`
- `DELETE` `/cart/promo`
- `POST` `/cart/promo`

## catalog

- `GET` `/catalog/categories`
- `GET` `/catalog/filters`
- `GET` `/catalog/products`
- `GET` `/catalog/products/:id/reviews`
- `POST` `/catalog/products/:id/reviews`
- `GET` `/catalog/products/:slug`
- `GET` `/catalog/search`
- `POST` `/catalog/variants/:id/stock-alert`

## checkout

- `POST` `/checkout`
- `POST` `/checkout/orders/:id/simulate-payment`
- `POST` `/checkout/shipping-options`
- `GET` `/checkout/track`

## health

- `GET` `/health`

## notifications

- `GET` `/notifications`
- `DELETE` `/notifications/:id`
- `POST` `/notifications/:id/read`
- `GET` `/notifications/push/public-key`
- `POST` `/notifications/push/subscribe`
- `POST` `/notifications/push/unsubscribe`
- `POST` `/notifications/read-all`
- `GET` `/notifications/unread-count`

## platform/stats

- `GET` `/platform/stats`

## platform/tenants

- `GET` `/platform/tenants`
- `POST` `/platform/tenants`
- `GET` `/platform/tenants/:id`
- `PATCH` `/platform/tenants/:id`
- `POST` `/platform/tenants/:id/domains`
- `DELETE` `/platform/tenants/:id/domains/:domainId`
- `POST` `/platform/tenants/:id/domains/:domainId/primary`

## shipping

- `GET` `/shipping/countries`
- `GET` `/shipping/quote`

## site

- `GET` `/site/config`
- `POST` `/site/contact`
- `GET` `/site/faq`
- `GET` `/site/gallery`
- `GET` `/site/home`
- `POST` `/site/newsletter`
- `GET` `/site/newsletter/confirm`
- `GET` `/site/newsletter/unsubscribe`
- `GET` `/site/pages/:slug`
- `GET` `/site/sitemap`

## webhooks

- `POST` `/webhooks/stripe`
