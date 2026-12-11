import { test, expect } from "@playwright/test";

test("a returned tuition receipt can be corrected and approved across both open desks", async ({ context, page: owner }) => {
  const buyer = "c6054510-286f-478a-91cf-68d78f680db2", id = "6554e2e1-a0ca-4a54-bff2-5fbe3351541e";
  const first = `${buyer}/initial.pdf`, replacement = `${buyer}/replacement.pdf`;
  let state = "pending_verification", proof = first, reason = "", unavailable = true;
  const starts = new Date(Date.now()+86_400_000).toISOString();
  await context.route("**/api/**", async route => {
    const {pathname}=new URL(route.request().url());
    const send=(json:unknown,status=200)=>route.fulfill({json,status});
    const pending=state==="pending_verification" ? 1 : 0;
    if (pathname==="/api/admin/payments") {
      if (unavailable) return send({error:"Payment records are unavailable. Please retry."},503);
      return send({total:pending,orders:0,enrollments:pending,page:1,pageSize:25,items:pending ? [{id,type:"enrollment",balance:false,kind:"Workshop tuition",ref:"Workshop: Test studio",details:"Workshop tuition",amount:350,customerName:"Fixture buyer",paymentProofPath:proof,bankName:"Tuition",createdAt:starts}] : []});
    }
    if (pathname==="/api/admin/stats") return send({pendingPayments:pending,pendingOrderPayments:0,pendingEnrollmentPayments:pending,ordersByStatus:{},totalOrders:0,newDesignsCount:0,newUsersThisWeek:0,upcomingSessionsCount:1,totalRevenue:state==="approved"?350:0,revenueOverTime:[],recentActivity:[],unreconciledTuition:0});
    if (pathname==="/api/storage/signed-url") return send({signedUrl:"/fixture-receipt.pdf"});
    if (pathname==="/api/upload") return send({success:true,filePath:replacement});
    if (pathname==="/api/enrollments" && route.request().method()==="GET") return send({enrollments:[{id,status:state,rejection_reason:reason,attended:false,class_sessions:{id,title:"Test studio",type:"in_person",starts_at:starts,ends_at:starts,status:"scheduled",price:350}}]});
    if (pathname==="/api/enrollments") {
      const body=route.request().postDataJSON(); expect(body.enrollmentId).toBe(id);
      if (body.action==="reject") {expect(body.expectedProofPath).toBe(first);reason=body.rejectionReason;state="rejected";}
      else if(body.action==="upload_proof"){expect(body.paymentProofPath).toBe(replacement);proof=replacement;state="pending_verification";}
      else {expect(body.action).toBe("approve");expect(body.expectedProofPath).toBe(replacement);state="approved";}
      return send({success:true});
    }
    return send({},404);
  });
  await owner.goto("/review");
  await expect(owner.getByRole("main").getByRole("alert")).toContainText("unavailable");
  await expect(owner.getByRole("heading",{name:"Queue is Clear"})).toHaveCount(0);
  unavailable=false;await owner.getByRole("button",{name:"Retry loading receipts"}).click();
  await owner.getByRole("button",{name:"Reject receipt",exact:true}).click();
  await owner.getByRole("textbox").fill("Please show the transfer date");
  await owner.getByRole("button",{name:"Confirm rejection"}).click();
  await expect(owner.getByRole("heading",{name:"Queue is Clear"})).toBeVisible();
  const customer=await context.newPage(); await customer.goto("/registrations");
  await expect(customer.getByText(/Please show the transfer date/)).toBeVisible();
  await customer.getByRole("button",{name:"Re-upload Payment Proof"}).click();
  await customer.locator('input[type=file]').setInputFiles({name:"replacement.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-fixture")});
  await customer.getByRole("button",{name:"Submit New Receipt"}).click();
  await expect(customer.getByText("pending verification",{exact:true})).toBeVisible();
  await owner.bringToFront(); await owner.getByRole("button",{name:"Refresh",exact:true}).click();
  await owner.getByRole("button",{name:"Approve settlement",exact:true}).click();
  await expect(owner.getByRole("heading",{name:"Queue is Clear"})).toBeVisible();
  await customer.bringToFront(); await customer.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(customer.getByText("approved",{exact:true})).toBeVisible();
  await owner.goto("/overview"); await expect(owner.getByTestId("stat-pending-count")).toHaveText("0");
  await expect(owner.getByTestId("stat-revenue-value")).toContainText("350 ETB");
});
