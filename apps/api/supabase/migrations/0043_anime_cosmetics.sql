-- Premium anime & NBA legends cosmetics collection
-- (One Piece, Naruto, Dragon Ball, Haikyuu!!, Frieren, and NBA Legends).
-- Priced significantly higher (450–1,200 arcade points) to reward regular Arcade play.
-- Safe on the live database: additive only.

insert into cosmetics (key, slot, name, price_points, is_starter, is_active, sort_order) values
  -- One Piece (Straw Hat Crew — all 10 members)
  ('luffy-straw-hat',       'hat',  'Luffy''s Straw Hat',        1200, false, true, 40),
  ('luffy-vest',            'neck', 'Luffy''s Red Vest',          650, false, true, 41),
  ('zoro-bandana',          'hat',  'Zoro''s Bandana',            550, false, true, 42),
  ('zoro-katana',           'held', 'Zoro''s Three Katanas',     1000, false, true, 43),
  ('nami-climatact',        'held', 'Nami''s Clima-Tact',         700, false, true, 44),
  ('usopp-goggles',         'hat',  'Usopp''s Sniper Goggles',    550, false, true, 45),
  ('usopp-kabuto',          'held', 'Usopp''s Kabuto Slingshot',  600, false, true, 46),
  ('sanji-suit',            'neck', 'Sanji''s Black Suit',        700, false, true, 47),
  ('chopper-hat',           'hat',  'Chopper''s Hat',             900, false, true, 48),
  ('chopper-cotton-candy',  'held', 'Chopper''s Cotton Candy',    550, false, true, 49),
  ('robin-cowboy-hat',      'hat',  'Robin''s Cowboy Hat',        650, false, true, 50),
  ('franky-shades',         'face', 'Franky''s Shades',           500, false, true, 51),
  ('franky-cola',           'held', 'Franky''s Super Cola',       500, false, true, 52),
  ('brook-afro',            'hat',  'Brook''s Soul King Afro',    850, false, true, 53),
  ('brook-guitar',          'held', 'Brook''s Shark Guitar',      750, false, true, 54),
  ('jinbe-haori',           'neck', 'Jinbe''s Haori',             700, false, true, 55),

  -- Naruto (Naruto, Sasuke, Sakura, Rock Lee, Akatsuki & Madara)
  ('leaf-headband',         'hat',  'Hidden Leaf Headband',       650, false, true, 56),
  ('naruto-hair',           'hat',  'Naruto''s Blonde Wig',       750, false, true, 57),
  ('naruto-whiskers',       'face', 'Nine-Tails Whiskers',        450, false, true, 58),
  ('naruto-jacket',         'neck', 'Naruto''s Orange Jacket',    750, false, true, 59),
  ('rasengan',              'held', 'Rasengan',                  1000, false, true, 60),
  ('sasuke-hair',           'hat',  'Sasuke''s Uchiha Wig',       800, false, true, 61),
  ('sharingan',             'face', 'Sharingan Eyes',            1100, false, true, 62),
  ('sasuke-cloak',          'neck', 'Sasuke''s Uchiha Tunic',     800, false, true, 63),
  ('chidori',               'held', 'Chidori',                   1000, false, true, 64),
  ('sakura-headband',       'hat',  'Sakura''s Red Headband',     550, false, true, 65),
  ('sakura-hair',           'hat',  'Sakura''s Pink Wig',         700, false, true, 66),
  ('sakura-seal',           'face', 'Byakugo Diamond Seal',       450, false, true, 67),
  ('sakura-vest',           'neck', 'Sakura''s Ninja Top',        600, false, true, 68),
  ('rock-lee-hair',         'hat',  'Rock Lee''s Bowl Cut',       650, false, true, 69),
  ('rock-lee-brows',        'face', 'Rock Lee''s Bushy Brows',    450, false, true, 70),
  ('rock-lee-suit',         'neck', 'Rock Lee''s Green Jumpsuit', 650, false, true, 71),
  ('akatsuki-hat',          'hat',  'Akatsuki Straw Hat',         900, false, true, 72),
  ('akatsuki-cloak',        'neck', 'Akatsuki Cloak',            1200, false, true, 73),
  ('madara-hair',           'hat',  'Madara''s Spiky Mane',       900, false, true, 74),
  ('madara-armor',          'neck', 'Madara''s Uchiha Armor',    1100, false, true, 75),
  ('madara-gunbai',         'held', 'Madara''s Gunbai Fan',      1000, false, true, 76),

  -- Dragon Ball (Main Characters: Goku, Vegeta, Piccolo, Trunks)
  ('goku-hair',             'hat',  'Goku''s Spiky Wig',          800, false, true, 77),
  ('ssj-hair',              'hat',  'Super Saiyan Hair',         1200, false, true, 78),
  ('goku-gi',               'neck', 'Goku''s Turtle Gi',          800, false, true, 79),
  ('dragon-ball',           'held', 'Four-Star Dragon Ball',      900, false, true, 80),
  ('vegeta-hair',           'hat',  'Vegeta''s Flame Wig',        800, false, true, 81),
  ('scouter',               'face', 'Saiyan Scouter',             750, false, true, 82),
  ('saiyan-armor',          'neck', 'Vegeta''s Saiyan Armor',     950, false, true, 83),
  ('piccolo-turban',        'hat',  'Piccolo''s Turban',          650, false, true, 84),
  ('piccolo-cape',          'neck', 'Piccolo''s Weighted Cape',   750, false, true, 85),
  ('trunks-hair',           'hat',  'Trunks''s Lavender Wig',     750, false, true, 86),
  ('trunks-jacket',         'neck', 'Trunks''s Capsule Jacket',   700, false, true, 87),
  ('trunks-sword',          'held', 'Trunks''s Brave Sword',      850, false, true, 88),

  -- Haikyuu!! (Main Team Jerseys & Volleyball)
  ('karasuno-jersey',       'neck', 'Karasuno Jersey',            600, false, true, 89),
  ('karasuno-libero',       'neck', 'Karasuno Libero Jersey',     650, false, true, 90),
  ('nekoma-jersey',         'neck', 'Nekoma Jersey',              550, false, true, 91),
  ('aoba-johsai-jersey',    'neck', 'Aoba Johsai Jersey',         550, false, true, 92),
  ('fukurodani-jersey',     'neck', 'Fukurodani Jersey',          550, false, true, 93),
  ('shiratorizawa-jersey',  'neck', 'Shiratorizawa Jersey',       600, false, true, 94),
  ('inarizaki-jersey',      'neck', 'Inarizaki Jersey',           600, false, true, 95),
  ('haikyuu-volleyball',    'held', 'Haikyuu Volleyball',         450, false, true, 96),

  -- Frieren: Beyond Journey's End (Frieren, Fern, Stark, Himmel, Eisen & Heiter)
  ('frieren-hair',          'hat',  'Frieren''s Twin-Tails',     1100, false, true, 97),
  ('frieren-robe',          'neck', 'Frieren''s Mage Coat',       850, false, true, 98),
  ('frieren-staff',         'held', 'Frieren''s Staff',          1000, false, true, 99),
  ('fern-hairpin',          'hat',  'Fern''s Wig & Hairpin',      750, false, true, 100),
  ('fern-coat',             'neck', 'Fern''s Mage Coat',          750, false, true, 101),
  ('fern-staff',            'held', 'Fern''s Staff',              850, false, true, 102),
  ('stark-hair',            'hat',  'Stark''s Crimson Wig',       650, false, true, 103),
  ('stark-coat',            'neck', 'Stark''s Crimson Coat',      750, false, true, 104),
  ('stark-axe',             'held', 'Stark''s Battle Axe',        900, false, true, 105),
  ('himmel-hair',           'hat',  'Himmel''s Hero Wig',         750, false, true, 106),
  ('himmel-cape',           'neck', 'Himmel''s Hero Cape',        900, false, true, 107),
  ('himmel-sword',          'held', 'Himmel''s Hero Sword',      1000, false, true, 108),
  ('eisen-helm',            'hat',  'Eisen''s Horned Helm',       700, false, true, 109),
  ('heiter-robe',           'neck', 'Heiter''s Priest Robe',      650, false, true, 110),

  -- NBA Legend Jerseys (Steph Curry, LeBron James, Michael Jordan, Kobe Bryant)
  ('curry-jersey',          'neck', 'Steph Curry Jersey',         950, false, true, 111),
  ('lebron-jersey',         'neck', 'LeBron James Jersey',       1000, false, true, 112),
  ('jordan-jersey',         'neck', 'Michael Jordan Jersey',     1200, false, true, 113),
  ('kobe-jersey',           'neck', 'Kobe Bryant Jersey',        1100, false, true, 114)
on conflict (key) do nothing;
