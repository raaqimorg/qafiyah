set lock_timeout = '5s';
set statement_timeout = '15s';

-- squawk-ignore renaming-column -- the release rolls out the API that reads the new name, and the old replica fails its key checks for about a minute until it stops
alter table plans rename column requests to hourly_request_limit;
-- squawk-ignore renaming-column -- the release rolls out the API that reads the new name, and the old replica fails its key checks for about a minute until it stops
alter table plans rename column burst to per_second_request_limit;
-- squawk-ignore renaming-column -- the release rolls out the API that reads the new name, and the old replica fails its key checks for about a minute until it stops
alter table plans rename column ip_ceiling to hourly_ip_request_limit;
-- squawk-ignore renaming-object -- no code names the constraints or the indexes
alter table plans rename constraint plans_requests_check to plans_hourly_request_limit_check;
-- squawk-ignore renaming-object -- no code names the constraints or the indexes
alter table plans rename constraint plans_burst_check to plans_per_second_request_limit_check;
-- squawk-ignore renaming-object -- no code names the constraints or the indexes
alter table plans rename constraint plans_ip_ceiling_check to plans_hourly_ip_request_limit_check;
-- squawk-ignore renaming-column -- the release rolls out the API that reads the new name, and the old replica fails its key checks for about a minute until it stops
alter table usage_hourly rename column requests to request_count;
-- squawk-ignore renaming-column -- the release rolls out the API that reads the new name, and the old replica fails its key checks for about a minute until it stops
alter table usage_hourly rename column hour to hour_start_at;
-- squawk-ignore renaming-column -- the release rolls out the API that reads the new name, and the old replica fails its key checks for about a minute until it stops
alter table users rename column plan to plan_slug;
-- squawk-ignore renaming-object -- no code names the constraints or the indexes
alter table users rename constraint users_plan_fkey to users_plan_slug_fkey;
-- squawk-ignore renaming-object -- no code names the constraints or the indexes
alter index api_keys_active rename to idx_api_keys_active;
-- squawk-ignore renaming-object -- no code names the constraints or the indexes
alter index sessions_expiry rename to idx_sessions_expiry;
-- squawk-ignore renaming-object -- no code names the constraints or the indexes
alter index users_email_lower rename to idx_users_email_lower;
-- squawk-ignore renaming-object -- no code names the constraints or the indexes
alter index users_email rename to idx_users_email;
-- squawk-ignore renaming-column -- the release rolls out the API that reads the new name, and the old replica fails its sign-ins for about a minute until it stops
alter table identities rename column provider_uid to provider_user_id;
