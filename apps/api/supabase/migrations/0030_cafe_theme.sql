-- Active visual theme for the Kennko projector wall and online live cafe (default: 'classic').

alter table shop_settings
  add column cafe_theme text not null default 'classic';

grant update (cafe_theme) on shop_settings to kennko_api;
