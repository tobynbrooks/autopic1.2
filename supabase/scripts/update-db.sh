#!/bin/sh
docker exec -i supabase_db_reward_autopic psql -U postgres -d postgres < ../db/customers-schema.sql