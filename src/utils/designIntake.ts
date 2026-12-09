import { parseNumericQuantity, validateDesignByProductType } from "@/utils/productTypes";
import { isValidStoragePathForUser } from "@/utils/validation";

const draftKeys = ["customerName","contactPhone","deliveryAddress","companyBrand","paperColor","paperColorHex","paperBorderHex","hasBottomCard","hasFoodLining","artworkMode","studioMode","logo_file_path","reference_image_path","dieline_file_path","design_parts","unitPriceEstimate","totalPriceEstimate","estimatedCurrency","length_mm","width_mm","height_mm","flute_grade","closure_type","capacity","fixed_quantity","pricing_mode","size_config"];

/** Both new briefs and revisions are customer input; never copy operational fields from either. */
export function designIntake(body: Record<string, unknown>, userId: string) {
  const raw = body.specsJson && typeof body.specsJson === "object" ? body.specsJson as Record<string,unknown> : {};
  const specs = Object.fromEntries(draftKeys.filter(k=>raw[k]!==undefined).map(k=>[k,raw[k]]));
  const file = String(body.filePath || "spec-draft-pending-artwork").trim();
  const text = (v:unknown,n:number) => typeof v === "string" ? v.trim().slice(0,n) : "";
  const title=text(body.title,200), quantity=text(String(body.quantity ?? ""),100);
  const count=parseNumericQuantity(quantity);
  if (!count || count < 1 || count > 50000) throw Error("Choose a whole quantity between 1 and 50,000 units.");
  if (!title || !quantity || !text(specs.customerName,150) || !text(specs.contactPhone,30) || !text(specs.deliveryAddress,500)) throw Error("Enter a project name, quantity, contact person, phone and delivery destination.");
  for (const path of [file,specs.logo_file_path,specs.reference_image_path,specs.dieline_file_path].filter(Boolean)) {
    if (!isValidStoragePathForUser(String(path),userId,"customer",{allowDraftSentinel:true})) throw Error("Invalid design attachment.");
  }
  const type=body.product_type ?? body.productType ?? raw.product_type;
  if(type === "corrugated_box" && ["length_mm","width_mm","height_mm"].some(k=> !Number.isInteger(Number(specs[k])))) throw Error("Enter length, width and height in whole millimetres.");
  if(type !== "safety_box" && specs.studioMode === "ready_upload" && file === "spec-draft-pending-artwork") throw Error("Attach your artwork or switch to the visual builder.");
  for (const k of ["customerName","companyBrand","paperColor","paperColorHex","paperBorderHex"]) if(specs[k]!==undefined && typeof specs[k]!=="string") throw Error("Invalid packaging specification.");
  if(specs.design_parts){
    if(typeof specs.design_parts!=="object" || Array.isArray(specs.design_parts)) throw Error("Invalid artwork details.");
    specs.design_parts=Object.fromEntries(Object.entries(specs.design_parts).filter(([k,v])=>["paperColor","paperColorHex","paperBorderHex","handleType","printFinish","inkColor","frontHeadline","frontSubtext","sideText","logoPlacement","hasBottomCard","hasFoodLining"].includes(k) && (typeof v==='boolean'||typeof v==='string'&&v.length<=200)));
  }
  const result=validateDesignByProductType({productType:type,quantity,gsm:body.gsm,filePath:file,specs});
  if (!result.ok) throw Error(result.error);
  const isBag=result.productType === "paper_bag";
  if (!isBag) for (const k of ["unitPriceEstimate","totalPriceEstimate","estimatedCurrency","design_parts","hasFoodLining","hasBottomCard","paperColor","paperColorHex","paperBorderHex"]) delete result.normalizedSpecs[k];
  return {title,quantity,file_path:file,product_type:result.productType,description:text(body.description,4000),dimensions:text(body.dimensions,200),gsm:isBag ? Number(body.gsm || 200) : null,handle_type:isBag ? text(body.handleType,100) : "Not applicable",print_finish:isBag ? text(body.printFinish,100) : result.productType === "safety_box" ? "Standard warning print" : "Factory reviewed carton print",urgency:text(body.urgency,100),specs_json:result.normalizedSpecs};
}
