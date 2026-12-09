/** Shape the public catalog explicitly, including when reading an older schema via HTTPS. */
const fields = ["id","name","description","price","category","product_type","specs_json","client","bundle_size","dimensions","gsm","handle_type","material","stock_quantity","is_available","is_featured","is_client_work","created_at","updated_at"];
export function catalogProduct(row: Record<string,unknown>) {
  const photos = Array.isArray(row.images) && row.images.length ? row.images : Array.isArray(row.image_urls) && row.image_urls.length ? row.image_urls : ["/images/photo_6_2026-09-05_00-36-03.jpg"];
  return {...Object.fromEntries(fields.filter(k=>row[k]!==undefined).map(k=>[k,row[k]])),price:Number(row.price),images:photos,image_urls:photos};
}
