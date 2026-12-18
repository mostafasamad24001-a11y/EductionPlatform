import { createDatabase, closeDatabase, withRestrictedRequestContext } from "@education-template/database";
console.log(typeof withRestrictedRequestContext, typeof createDatabase);
