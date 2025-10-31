## Install Supabase
```shell
brew install supabase/tap/supabase
# If Docker isn't installed
brew install docker
# start supabase
supabase start
# stop again
supabase stop
# Reset local data: 
supabase db reset
# Apply migrations: 
supabase db push
```

This runs:

- PostgreSQL with the Supabase schema

- API (PostgREST)
Auth, Storage, Realtime, and Studio (web UI)

- Access it
- API: http://localhost:54321
- Studio: http://localhost:54323
- Postgres: localhost:54322 user postgres, password postgre

You can add users in the Studio.

## Admin Panel
To start the admin-panel using the local backend you can provide the `.env` to use:

    cd ../admin-panel
    ENV_FILE=.env.local && npm run dev 