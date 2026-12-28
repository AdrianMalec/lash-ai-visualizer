update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now())
where email = 'adrian.malec2002@gmail.com';

update public.profiles set status = 'approved'
where email = 'adrian.malec2002@gmail.com';

insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'adrian.malec2002@gmail.com'
on conflict (user_id, role) do nothing;

select p.email, p.status, r.role
from public.profiles p left join public.user_roles r on r.user_id = p.id
where p.email = 'adrian.malec2002@gmail.com';