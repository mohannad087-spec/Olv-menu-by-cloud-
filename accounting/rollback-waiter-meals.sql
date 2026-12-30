-- Modify only the two menu links. Preserve the current authorization, grants and other fields.
do $patch$
declare
  body text := pg_catalog.pg_get_functiondef('public.waiter_menu()'::regprocedure);
  old_links text := $before$'meal_addon_id', case when p.meal_price > 0 then p.meal_addon_id end,
        'double_addon_id', case when p.double_meal_price > 0 then p.double_addon_id end,$before$;
  new_links text := $after$'meal_addon_id', p.meal_addon_id, 'double_addon_id', p.double_addon_id,$after$;
begin
  if array_length(string_to_array(body,old_links),1) is distinct from 2
     or position(new_links in body)>0 then
    raise exception 'Unexpected waiter_menu definition. Review before changing meal links.';
  end if;
  execute replace(body,old_links,new_links);
end;
$patch$;
