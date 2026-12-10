// Activate only after an authenticated, rate-limited server integration is ready.
// POST contactEndpoint: {kind, name, email, message}; response: {accepted:true, receipt:string}.
// POST copyEndpoint: {receipt}; response: {accepted:true}.
// The server binds the receipt to the original verified recipient. Never place mail credentials here.
export const contactConfig = Object.freeze({ contactEndpoint: '', copyEndpoint: '', etsyShopUrl: 'https://www.etsy.com/de/people/x4n8urqkdearu8d2' });
