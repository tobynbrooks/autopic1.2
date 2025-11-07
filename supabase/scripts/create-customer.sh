source ../../mobile-app/.env.local

CUSTOMER_EMAIL=${CUSTOMER_EMAIL:-alice@example.com}

curl -i \
  -X POST http://127.0.0.1:54321/functions/v1/signup-customer \
  -H "Authorization: Bearer $EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY" \
  -H "apikey: $EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "'"${CUSTOMER_EMAIL}"'",
    "password": "secret123",
    "firstName": "Alice",
    "lastName": "Example",
    "carRegistration": "ABC123",
    "notificationsEnabled": true
  }'

docker exec -i supabase_db_reward_autopic psql -U postgres -d postgres <<SQL
update auth.users
set email_confirmed_at = now()
where email = '${CUSTOMER_EMAIL}';
SQL
