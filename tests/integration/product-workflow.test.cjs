const {test}=require('node:test');
const {exerciseFactory}=require('../support/factory.cjs');
test('factory review, revision, deposit retry, production tracking, balance and delivery reconcile across both desks',exerciseFactory);
