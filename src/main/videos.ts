// "Video AI hay" (Kiến thức → Video): real videos only. YouTube channels are read from YouTube's public RSS feeds
// (no account, no key, 30-min cache). TikTok / Instagram / X / Facebook Reels have no public feed, so those come from
// links members share in the community (cloud table shared_videos); a link is accepted only if it points at a video.
import { log } from './core';
import { getSetting, setSetting } from './db';
import { preview } from './news';

export type Platform = 'youtube' | 'tiktok' | 'douyin' | 'instagram' | 'x' | 'facebook';
export type VideoItem = { id: string; title: string; link: string; platform: Platform; image: string | null; date: number; source: string; lang: VLang; topic: string; short: boolean; views: number; desc: string; by: 'feed' | 'member' | 'mine'; sharer?: string; sharerId?: string; shareId?: string };
export type VLang = 'vi' | 'en' | 'ja' | 'ko' | 'zh' | 'de' | 'hi';
type VFeed = { mine?: boolean; id: string; name: string; ch: string; lang: VLang; topic: string; only?: boolean };

// channels checked by hand on 2026-12-10: all post about AI, all had uploads in the last weeks
export const VFEEDS: VFeed[] = [
  // tiếng Việt
  { id: 'nhatanh', name: 'Nhật Anh AI', ch: 'UCA_COBb6hjOWBYGRUBHwy6g', lang: 'vi', topic: 'howto' },
  { id: 'huydao', name: 'Huy Dao', ch: 'UCYYZ6k9B70YW1nP-qAJ8A-w', lang: 'vi', topic: 'howto' },
  { id: 'vietnguyen', name: 'Việt Nguyễn AI', ch: 'UC66_4puPl1OFS3YAeZ7tRdw', lang: 'vi', topic: 'code' },
  { id: 'sonzim', name: 'Sơn Zim', ch: 'UCuSDlq2Gttgr216nKb4Gzdg', lang: 'vi', topic: 'aivideo' },
  { id: 'vincentdo', name: 'Vincent Do | AI & SEO', ch: 'UCzi1p5UT-eXRj7InxNli96A', lang: 'vi', topic: 'howto' },
  { id: '5phutai', name: 'Thanh Trần - 5 Phút AI', ch: 'UCTumIe5W_2OoKUEDAq3xsKQ', lang: 'vi', topic: 'code' },
  { id: 'thanhhai', name: 'Thanh Hai - Learn AI', ch: 'UCStnDk8kSUWQqasAUAOKMBw', lang: 'vi', topic: 'howto' },
  { id: 'vanlinh', name: 'Thái Vân Linh Skills Bridge', ch: 'UCzaC03puDGMjmDdhlWaqTFQ', lang: 'vi', topic: 'aivideo' },
  { id: 'truongphuong', name: 'Trương Phương', ch: 'UCWGAdtJwk_ZM_TMnIea3_mg', lang: 'vi', topic: 'code' },
  { id: 'holetex', name: 'Holetex', ch: 'UCd3lwxW89gegn-6rgLdXugw', lang: 'vi', topic: 'howto' },
  { id: 'phungai', name: 'Phùng AI', ch: 'UCHRufE3tApyHFTFJIBlkAgw', lang: 'vi', topic: 'aivideo' },
  { id: 'metics', name: 'Metics Media | Tiếng Việt', ch: 'UCLtiaT8zEM_kEQvoJtc6vlQ', lang: 'vi', topic: 'code' },
  { id: 'h2dev', name: 'H2Dev', ch: 'UCuBn_w2A-mmzdrdiMn9BXxQ', lang: 'vi', topic: 'mmo' },
  { id: 'lhviet', name: 'Lê Hoàng Việt - AI & Video Business', ch: 'UCprZwzk_Ju0MEhQnbC-VZnA', lang: 'vi', topic: 'aivideo' },
  { id: 'dgiang', name: 'Phan Đông Giang - Học AI', ch: 'UCpmi5UqPZjMMMYMlRzRU8dg', lang: 'vi', topic: 'aivideo' },
  { id: 'mcbai', name: 'MCB AI', ch: 'UCBHSt-tJgmAhcPJRTQ-AdXQ', lang: 'vi', topic: 'aivideo' },
  { id: 'hoanglabz', name: 'Hoang Labz', ch: 'UCyAi9Z7sYn_cv-wPwtCmD0w', lang: 'vi', topic: 'aivideo' },
  { id: 'hmthang', name: 'Hồ Mạnh Thắng', ch: 'UCy3iNR1gkLD6T6aciNhsmaQ', lang: 'vi', topic: 'mmo', only: true },
  { id: 'duyluan', name: 'Duy Luân Dễ Thương', ch: 'UCQ0jSGgYMLmRMeTE6UaPPXg', lang: 'vi', topic: 'news', only: true },
  { id: 'thinkview', name: 'ThinkView', ch: 'UCMRCjWYwR5p2Plp_0ehIG6g', lang: 'vi', topic: 'news', only: true },
  { id: 'under30', name: 'Under30', ch: 'UCb_QKUcG5UR2-36Aj5A3JNg', lang: 'vi', topic: 'aivideo', only: true },
  { id: 'maz', name: 'Maz The Analyst', ch: 'UCClTa_jbo8yksWrtJJBejVw', lang: 'vi', topic: 'code', only: true },
  // English
  // added 10/12/2026 after checking each RSS: still posting in the last 45 days, mostly AI videos
  { id: 'danh', name: 'Danh Startup', ch: 'UCP0u_cH_4z7j7t1RgVsdJNw', lang: 'vi', topic: 'mmo', only: true },
  { id: 'giangx', name: 'GiangxAI', ch: 'UC5fDXaVFPurTa1FtMfEcebQ', lang: 'vi', topic: 'aivideo' },
  { id: 'phongmenly', name: 'Phong Menly - AI Go Global', ch: 'UC2GRYuA71V4OoeGuPnPsU9A', lang: 'vi', topic: 'howto' },
  { id: 'officeai', name: 'The Office AI', ch: 'UCTqXta3deVf2esfClSAHiCA', lang: 'vi', topic: 'code' },
  { id: 'bizmate', name: 'BizMate AI', ch: 'UCrAXctjaddmG8ctC3Eoha3w', lang: 'vi', topic: 'howto' },
  { id: 'thanhcong', name: 'Thành Công - AI thực chiến', ch: 'UC5pLofO7EhUJJFa7UfVZnnQ', lang: 'vi', topic: 'prompt' },
  { id: 'quyen', name: 'Quyến Học AI', ch: 'UC_F3TNgIwH1KvhOopPiM9ww', lang: 'vi', topic: 'prompt' },
  { id: 'tuandinh', name: 'Tuấn Đình MMO - Video AI', ch: 'UCIr04Qdv74LyHz2uNdeWW-Q', lang: 'vi', topic: 'mmo' },
  { id: 'hocvienai', name: 'Học Viện AI', ch: 'UCs-BX3ZeknRCekvEDWmfHLg', lang: 'vi', topic: 'prompt' },
  { id: 'thangai', name: 'Thang AI Maker', ch: 'UClNuGHEX2fTqCEPH1DianQg', lang: 'vi', topic: 'mmo', only: true },
  { id: 'duyai', name: 'Duy AI', ch: 'UC7WJ4I7SYNK3jOP3L4GZFDw', lang: 'vi', topic: 'mmo' },
  { id: 'dinhdung', name: 'Đình Dũng - Anti Anti AI', ch: 'UC-W0-c1-r7oIQQNUFaSHtZA', lang: 'vi', topic: 'mmo' },
  { id: 'nhuan', name: 'Nguyễn Đức Nhuận AI', ch: 'UCUC80xV4bFbqExGCbjF1IEw', lang: 'vi', topic: 'aivideo' },
  { id: 'weekend', name: 'Weekend Build', ch: 'UCuPxkkymEwtU-GAI97S-pVw', lang: 'vi', topic: 'aivideo' },
  { id: 'ngheconso', name: 'Nghề Công Sở', ch: 'UCCzF0CFHjnHD82RFAUJdpzA', lang: 'vi', topic: 'prompt' },
  { id: 'vanthe', name: 'Văn Thế Web', ch: 'UCtL4Qaa-Aa-AHM614Zew9yQ', lang: 'vi', topic: 'aivideo' },
  { id: 'haigiang', name: 'Hai Giang', ch: 'UCe5ULGneDFZwmZgRxBhru6A', lang: 'vi', topic: 'aivideo' },
  { id: 'miai', name: 'Mì AI', ch: 'UC365cnQJJlXu9WO0o0bzEQw', lang: 'vi', topic: 'code' },
  { id: 'vunguyen', name: 'Vũ Nguyễn Coder', ch: 'UC-8e7FmVbkmFWriTUSEqUKg', lang: 'vi', topic: 'code' },
  { id: 'dunglai', name: 'Dũng Lại Lập Trình', ch: 'UCMYT8xymrm4VOP241b86MCQ', lang: 'vi', topic: 'code', only: true },
  { id: 'hoidanit', name: 'Hỏi Dân IT', ch: 'UCVkBcokjObNZiXavfAE1-fA', lang: 'vi', topic: 'code', only: true },
  { id: 'vumko', name: 'Vu MKO', ch: 'UCANgyPAJBjuDGaFRJw9uwdg', lang: 'vi', topic: 'mmo', only: true },
  { id: 'giaothuan', name: 'Giáo Thuận AI', ch: 'UCpvwFRrjp94l2xXSXs2ZJ1g', lang: 'vi', topic: 'prompt', only: true },
  { id: 'minhnguyen', name: 'Minh Nguyen', ch: 'UCgjq6h_tzl2g0mW55jbqtVQ', lang: 'vi', topic: 'mmo', only: true },
  { id: 'crom', name: 'Crom Creator', ch: 'UCMDnntm9s12dH99otM3sKDg', lang: 'vi', topic: 'aivideo', only: true },
  { id: 'phocap', name: 'Phổ cập AI hệ con nhà nghèo', ch: 'UCR8NnU_ZtM2L4B6PKo0SBAA', lang: 'vi', topic: 'howto', only: true },
  { id: 'hoadata', name: 'Hòa Data – No-code & AI', ch: 'UCJxtRCHBguqycDTfw0YZMdA', lang: 'vi', topic: 'code', only: true },
  { id: 'bigman', name: 'Big Man Marketing', ch: 'UC93U-KTyrJMtF6Vm7LjmqNw', lang: 'vi', topic: 'mmo', only: true },
  { id: 'wolfe', name: 'Matt Wolfe', ch: 'UChpleBmo18P08aKCIgti38g', lang: 'en', topic: 'news' },
  { id: 'aiexp', name: 'AI Explained', ch: 'UCNJ1Ymd5yFuUPtn21xtRbbw', lang: 'en', topic: 'news' },
  { id: 'wesroth', name: 'Wes Roth', ch: 'UCqcbQf6yw5KzRoDDcZ_wBSw', lang: 'en', topic: 'news' },
  { id: '2mp', name: 'Two Minute Papers', ch: 'UCbfYPyITQ-7l4upoX8nvctg', lang: 'en', topic: 'news' },
  { id: 'openai', name: 'OpenAI', ch: 'UCXZCJLdBC09xxGZ6gcdrc6A', lang: 'en', topic: 'news' },
  { id: 'anthropic', name: 'Anthropic', ch: 'UCrDwWp7EBBv4NwvScIpBDOA', lang: 'en', topic: 'news' },
  { id: 'deepmind', name: 'Google DeepMind', ch: 'UCP7jMXSY2xbc3KCAE0MHQ-A', lang: 'en', topic: 'news' },
  { id: 'theoretically', name: 'Theoretically Media', ch: 'UC9Ryt3XOGYBoAJVsBHNGDzA', lang: 'en', topic: 'aivideo' },
  { id: 'curious', name: 'Curious Refuge', ch: 'UClnFtyUEaxQOCd1s5NKYGFA', lang: 'en', topic: 'aivideo' },
  { id: 'tao', name: 'Tao Prompts', ch: 'UCc1qMq2UBJD9cSKbeBwGoZQ', lang: 'en', topic: 'aivideo' },
  { id: 'mattvid', name: 'MattVidPro', ch: 'UC5Wz4fFacYuON6IKbhSa7Zw', lang: 'en', topic: 'aivideo' },
  { id: 'olivio', name: 'Olivio Sarikas', ch: 'UCCKx8mAHiFus-XYQLy_WnaA', lang: 'en', topic: 'aivideo' },
  { id: 'aiadv', name: 'The AI Advantage', ch: 'UCHhYXsLBEVVnbvsq57n1MTQ', lang: 'en', topic: 'howto' },
  { id: 'futurepedia', name: 'Futurepedia', ch: 'UC_RovKmk0OCbuZjA8f08opw', lang: 'en', topic: 'howto' },
  { id: 'allabout', name: 'All About AI', ch: 'UCR9j1jqqB5Rse69wjUnbYwA', lang: 'en', topic: 'code' },
  { id: 'riley', name: 'Riley Brown', ch: 'UCMcoud_ZW7cfxeIugBflSBw', lang: 'en', topic: 'code' },
  { id: 'fireship', name: 'Fireship', ch: 'UCsBjURrPoezykLs9EqgamOA', lang: 'en', topic: 'code' },
  { id: 'greg', name: 'Greg Isenberg', ch: 'UCPjNBjflYl0-HQtUvOx0Ibw', lang: 'en', topic: 'mmo' },
  { id: 'youri', name: 'Youri van Hofwegen', ch: 'UCdR7eGozLjafYMTd2BFnJaQ', lang: 'en', topic: 'mmo' },
  { id: 'parker', name: 'Parker Prompts', ch: 'UCaNk22cLid93kifuVbVapcQ', lang: 'en', topic: 'prompt' },
  { id: 'sabrina', name: 'Sabrina Ramonov', ch: 'UCiGWNa6QK6CiKPvv5-YPv8g', lang: 'en', topic: 'prompt' },
  { id: 'patrick', name: 'Patrick Dang', ch: 'UCLOzkJ9W9fntCGyYfUwMPew', lang: 'en', topic: 'mmo', only: true },
  { id: 'alicia', name: 'Alicia Lyttle', ch: 'UCchfCBPdLeDf5hjKUmGpVqQ', lang: 'en', topic: 'mmo', only: true },
  { id: 'saraev', name: 'Nick Saraev', ch: 'UCbo-KbSjJDG6JWQ_MTZ_rNA', lang: 'en', topic: 'mmo', only: true },
  { id: 'markai', name: 'Mark Ai Guy', ch: 'UCFM1cy1pkCbdp1hAZMb-HvA', lang: 'en', topic: 'mmo', only: true },
  { id: 'jordan', name: 'Jordan Welch', ch: 'UC5deKm1RRbcoUIuLuSCFprg', lang: 'en', topic: 'mmo', only: true },
  { id: 'aimaster', name: 'AI Master', ch: 'UC0yHbz4OxdQFwmVX2BBQqLg', lang: 'en', topic: 'howto', only: true },
  { id: 'jeffsu', name: 'Jeff Su', ch: 'UCwAnu01qlnVg1Ai2AbtTMaA', lang: 'en', topic: 'howto' },
  { id: 'grace', name: 'Grace Leung', ch: 'UCrB7UFnkosBjAhOg3a9NdWw', lang: 'en', topic: 'howto' },
  { id: 'robai', name: 'Rob The AI Guy', ch: 'UC0FBv8ckxw1hrZxbUm3G7hA', lang: 'en', topic: 'howto' },
  { id: 'aigrid', name: 'TheAIGRID', ch: 'UCbY9xX3_jW5c2fjlZVBI4cg', lang: 'en', topic: 'news' },
  { id: 'berman', name: 'Matthew Berman', ch: 'UCawZsQWqfGSbCI5yjkdVkTA', lang: 'en', topic: 'news' },
  { id: 'worldofai', name: 'WorldofAI', ch: 'UC2WmuBuFq6gL08QYG-JjXKw', lang: 'en', topic: 'news' },
  { id: 'claude', name: 'Claude', ch: 'UCV03SRZXJEz-hchIAogeJOg', lang: 'en', topic: 'news' },
  { id: 'dankieft', name: 'Dan Kieft', ch: 'UCdNj_PP__5kKtjZabuEjbqA', lang: 'en', topic: 'aivideo' },
  { id: 'conor', name: 'Creating with Conor', ch: 'UC-TCNuRc61HZTjYY81qRuew', lang: 'en', topic: 'aivideo' },
  { id: 'skai', name: 'Skai Generated', ch: 'UCjOECfP68yG0AIhbltv05xw', lang: 'en', topic: 'aivideo' },
  { id: 'roboverse', name: 'Roboverse', ch: 'UCZ3KGRwOA_uONNE_6VGG2bA', lang: 'en', topic: 'aivideo' },
  { id: 'isa', name: 'Isa does AI', ch: 'UC7w-h_xk9cYZefKk-_JcKNg', lang: 'en', topic: 'aivideo' },
  { id: 'higgs', name: 'Higgsfield AI', ch: 'UCh13OyDSm-Kb8ij3yZArtFg', lang: 'en', topic: 'aivideo', only: true },
  { id: 'ailabs', name: 'AI LABS', ch: 'UCelfWQr9sXVMTvBzviPGlFw', lang: 'en', topic: 'code' },
  { id: 'nate', name: 'Nate Herk | AI Automation', ch: 'UC2ojq-nuP8ceeHqiroeKhBA', lang: 'en', topic: 'code' },
  { id: 'leon', name: 'Leon van Zyl', ch: 'UCtevzRsHEKhs-RK8pAqwSyQ', lang: 'en', topic: 'code' },
  { id: 'n8n', name: 'n8n', ch: 'UCiHVTkJtWSdc9N3h0nUGWLg', lang: 'en', topic: 'code' },
  { id: 'tim', name: 'Tech With Tim', ch: 'UC4JX40jDee_tINbkjycV4Sg', lang: 'en', topic: 'code', only: true },
  { id: 'mikey', name: 'Mikey No Code', ch: 'UCde0vB0fTwC8AT3sJofFV0w', lang: 'en', topic: 'code', only: true }, 
  { id: 'quahd', name: 'Quạ HD', ch: 'UCdvMbVq9yesFYRSr-YmpgmQ', lang: 'vi', topic: 'aivideo', only: true },
  // official launches (Nano Banana, Gemini, Antigravity…) land here first
  { id: 'gemini', name: 'Google Gemini', ch: 'UCNW6J6bFBIAmvbrnE0rCPnA', lang: 'en', topic: 'news' },
  { id: 'google', name: 'Google', ch: 'UCK8sQmJBp8GCxrOtXWBpyEA', lang: 'en', topic: 'news', only: true },
  { id: 'antigravity', name: 'Google Antigravity', ch: 'UC_eVxIPHFZm7oF_gET0x-8Q', lang: 'en', topic: 'code' },
  { id: 'gdev', name: 'Google for Developers', ch: 'UC_x5XG1OV2P6uZZ5FSM9Ttw', lang: 'en', topic: 'code', only: true },
  // English (US / UK / EU)
  { id: 'ondrej', name: 'David Ondrej', ch: 'UCPGrgwfbkjTIgPoOh2q1BAg', lang: 'en', topic: 'code' },
  { id: 'ottley', name: 'Liam Ottley', ch: 'UCui4jxDaMb53Gdh-AZUTPAg', lang: 'en', topic: 'mmo' },
  { id: 'peteryang', name: 'Peter Yang', ch: 'UCnpBg7yqNauHtlNSpOl5-cg', lang: 'en', topic: 'howto' },
  // Japan
  { id: 'imanyu', name: 'いまにゅのAIプログラミング塾', ch: 'UC0xRMqPOyRNPTaL6BxhbCnQ', lang: 'ja', topic: 'code', only: true },
  { id: 'mikimiki', name: 'mikimiki web スクール', ch: 'UChxtIA33ty53Hh4MmkXNASg', lang: 'ja', topic: 'howto', only: true },
  { id: 'aimaru', name: 'あいまる / AIで毎日を効率化', ch: 'UCUzEa34t9fzIo8k2czgsjfA', lang: 'ja', topic: 'howto' },
  { id: 'aisennin', name: 'AI仙人', ch: 'UCRxPq02pjQS_ax60gcTSDHQ', lang: 'ja', topic: 'howto', only: true },
  { id: 'keito', name: 'KEITO【AI&WEB ch】', ch: 'UCfapRkagDtoQEkGeyD3uERQ', lang: 'ja', topic: 'news', only: true },
  { id: 'nyanta', name: 'にゃんたのAIチャンネル', ch: 'UCZQVTC3uLCyuJUOcRlguazA', lang: 'ja', topic: 'code' },
  { id: 'aishueki', name: 'AI収益化ラボ', ch: 'UCvwle25gm0dAecqQJjdBOng', lang: 'ja', topic: 'mmo', only: true },
  { id: 'aidaigaku', name: 'AI大学【AI&ChatGPT最新情報】', ch: 'UCXo1SsIDZ_dke2Nr1r3qk6w', lang: 'ja', topic: 'news' },
  { id: 'takumu', name: 'たくむ【AI効率化】', ch: 'UCQS_En3RoNVc4z-77tEkzaA', lang: 'ja', topic: 'howto', only: true },
  { id: 'lupin', name: 'ルパン【AIアフィリエイト】', ch: 'UC40MXYe9jrs-hNPF1HyA7CA', lang: 'ja', topic: 'mmo', only: true },
  // Korea
  { id: 'rootai', name: '이동훈의 루트AI', ch: 'UCDq9_N34UnlMSlFB4kWE15w', lang: 'ko', topic: 'howto', only: true },
  { id: 'hongarin', name: '홍아린 AI', ch: 'UCxPcb3p7xndgnYBvZW_lcmg', lang: 'ko', topic: 'howto', only: true },
  { id: 'acre', name: '에이커, 돈이되는 AI와 이커머스', ch: 'UC6PuL8-eXqizOYtvLCK9iJQ', lang: 'ko', topic: 'mmo', only: true },
  { id: 'jaychoi', name: 'Jay Choi | 인디해커 라이프', ch: 'UCFmYIak2sRBXt2M3ep6U3QA', lang: 'ko', topic: 'mmo', only: true },
  { id: 'aisync', name: 'AI싱크클럽', ch: 'UCouEEn-xhyTN9K6wSXjBbVQ', lang: 'ko', topic: 'howto', only: true },
  { id: 'survai', name: '생존AI', ch: 'UCZ-cyNeQAQfcZt-gEuX06Zg', lang: 'ko', topic: 'howto', only: true },
  { id: 'jangpm', name: '일잘러 장피엠', ch: 'UCSkpTOEl_zW6b4Y7M_Prefg', lang: 'ko', topic: 'howto', only: true },
  { id: 'greenele', name: '그린코끼리 AI', ch: 'UCtjw0e8tJrn4mS9nhbLZZ7A', lang: 'ko', topic: 'howto', only: true },
  // China
  { id: 'yingxia', name: '盈夏AI轻创业', ch: 'UC9y_dhqHFtMYQx8jfZqZCvA', lang: 'zh', topic: 'mmo', only: true },
  { id: 'lichang', name: '李厂长来了', ch: 'UC0v9b0Z00wWED_vGy-Q6ibg', lang: 'zh', topic: 'howto', only: true },
  { id: 'agentdev', name: 'Agent开发教程', ch: 'UC22FuAH4qg9IFWqJhvPm4FQ', lang: 'zh', topic: 'code', only: true },
  { id: 'dajie', name: '达姐AI说', ch: 'UCLPXAooRRtGhgiN_k98p9BQ', lang: 'zh', topic: 'howto', only: true },
  { id: 'miaodong', name: '喵懂 AI', ch: 'UCq9pvRTx0cWCdIbUdy2CSWQ', lang: 'zh', topic: 'news', only: true },
  // Taiwan / Hong Kong
  { id: 'garychen', name: 'Gary Chen', ch: 'UC9C3t-3ocL0LiwGRD0gBJ8A', lang: 'zh', topic: 'howto', only: true },
  { id: 'iveai', name: 'Iveai - I\'ve AI', ch: 'UCu41gi0anqX-IcSh-oHmZfQ', lang: 'zh', topic: 'howto', only: true },
  { id: 'qiqi', name: '七七行銷筆記', ch: 'UCo2eY8Nk3lPOh6sef1sQx_Q', lang: 'zh', topic: 'mmo', only: true },
  { id: 'kejitu', name: '科技兔', ch: 'UCNy_IhMhzIZIwgANsFP7kBg', lang: 'zh', topic: 'news', only: true },
  { id: 'kong', name: '孔老師AI研習社', ch: 'UCpnBpREMjMNFvLTLnc2iLPQ', lang: 'zh', topic: 'howto' },
  { id: 'kebo', name: '可波 AI 白話', ch: 'UClPRwe212FglaJepsIgURWg', lang: 'zh', topic: 'howto' },
  { id: 'heison', name: 'Heison | AI 學習', ch: 'UCETwSHYxQhigg4AOWqeVTYA', lang: 'zh', topic: 'howto' },
  { id: 'timchan', name: 'Tim Chan AI', ch: 'UCF46qxGNea5kWYsv09NkY0Q', lang: 'zh', topic: 'howto' },
  { id: 'fanko', name: 'Fanko AI範式', ch: 'UCCNBjB4bwVtcoRjFH-q8hYg', lang: 'zh', topic: 'howto' },
  { id: 'papaya', name: 'PAPAYA 電腦教室', ch: 'UCdEpz2A4DzV__4C1x2quKLw', lang: 'zh', topic: 'howto', only: true },
  // Germany
  { id: 'lebersorger', name: 'Dominik Lebersorger', ch: 'UCTXLdE42aCyk4BdshycdcSA', lang: 'de', topic: 'mmo', only: true },
  { id: 'keil', name: 'Jonas Keil', ch: 'UCPicjtG0UwZ7n5HrpqRw-Vw', lang: 'de', topic: 'howto' },
  { id: 'igl', name: 'Daniel Igl', ch: 'UC0Ry_26cQ2hMzo_O7Iu7Reg', lang: 'de', topic: 'howto' },
  { id: 'everlast', name: 'Everlast AI', ch: 'UC8T5gQ4U4GbI2h8kYCkEcvg', lang: 'de', topic: 'code' },
  { id: 'aierfolg', name: 'AiErfolg', ch: 'UCdvahShEeubNmcQSUEOpkYw', lang: 'de', topic: 'mmo' },
  { id: 'magnussen', name: 'Christoph Magnussen', ch: 'UCDx6L69jmKBJbNu5GnkCilg', lang: 'de', topic: 'news', only: true },
  { id: 'akki', name: 'Akademie für KI', ch: 'UCP0SLk271Ov781xSxG__7mA', lang: 'de', topic: 'howto' },
  { id: 'ivanov', name: 'Julian Ivanov | KI-Automatisierung', ch: 'UCdoTbckiMelGtWvGMfhlkgQ', lang: 'de', topic: 'code' },
  { id: 'schmedding', name: 'Leonard Schmedding', ch: 'UCiKCgeGNFCoLF086q-Bl-HA', lang: 'de', topic: 'howto', only: true },
  { id: 'unfair', name: 'Unfairer Vorteil | KI', ch: 'UCIpZRYBX_zm_o9G8fAl1S7A', lang: 'de', topic: 'mmo' },
  { id: 'cinetiq', name: 'Cinetiq - AI Video & Marketing', ch: 'UC6Y1kbmjgVozhs41nQ6QT8A', lang: 'de', topic: 'aivideo' },
  // India
  { id: 'ishan', name: 'Ishan Sharma', ch: 'UCY6N8zZhs2V7gNTUxPuKWoQ', lang: 'hi', topic: 'mmo', only: true },
  { id: 'ayushman', name: 'Ayushman Pandita', ch: 'UCyWN-BnWSKeHEnNOYvvpNnA', lang: 'hi', topic: 'howto' },
  { id: 'hrishikesh', name: 'Hrishikesh Roy', ch: 'UC8dTfoE3auBa5YLHcJ0GycA', lang: 'hi', topic: 'howto' },
  { id: 'aniket', name: 'Creator Aniket', ch: 'UCeJcKEfxtOk3iX6gQCkyUbQ', lang: 'hi', topic: 'mmo', only: true },
  { id: 'skillpay', name: 'SkillPay', ch: 'UC9eBThMSbBSJ3vq6TeBXPLw', lang: 'hi', topic: 'mmo' },
  { id: 'ailearners', name: 'AI Learners India', ch: 'UCjECA8ZHP52yFjKyRW4-8Hw', lang: 'hi', topic: 'howto' },
  { id: 'vaibhav', name: 'Vaibhav Sisinty', ch: 'UClXAalunTPaX1YV185DWUeg', lang: 'en', topic: 'mmo' },
];
const AI = /\b(AI|A\.I\.?|GPT|ChatGPT|Claude|Gemini|Copilot|Grok|LLM|Sora|Veo|Kling|Runway|Midjourney|DeepSeek|Qwen|OpenAI|Anthropic|n8n|agents?|prompt|CapCut|Seedance|Higgsfield|Dreamina|Hailuo|Suno|ElevenLabs|HeyGen|Flux|Nano Banana|Codex|Cursor|NotebookLM|Perplexity|Skills?|KI)\b|trí tuệ nhân tạo|tự động ho[áa]|人工智能|人工知能|生成AI|인공지능|ＡＩ|एआई/i;
// topic of one video from its title (falls back to the channel's usual topic)
const TOPICS: [string, RegExp][] = [
  ['mmo', /kiếm (tiền|\$|đô)|thu nhập|\$\d|\d+ ?(triệu|tr|k|usd)\b|\b(affiliate|money|income|side hustles?|freelanc\w*|upwork|fiverr|clients?|khách hàng|business|kinh doanh|bán hàng|shopee|tiktok shop|startup|faceless|youtube automation|passive|make \$|monetiz\w*)\b/i],
  ['prompt', /\b(prompts?|câu lệnh|content|kịch bản|script|copywriting|caption|hook|ý tưởng|ideas?|viết bài|viết|storytelling|brand|thương hiệu|skills?)\b/i],
  ['aivideo', /\b(video|phim|film|movie|animation|hoạt hình|veo|kling|sora|runway|seedance|hailuo|higgsfield|heygen|dreamina|midjourney|ảnh|image|capcut|edit|dựng|mv|nhân vật|character|lip ?sync|avatar)\b|làm phim|tạo video/i],
  ['code', /\b(code|coding|claude code|codex|cursor|n8n|agents?|mcp|api|automation|automate|workflow|vibe cod\w*|app|website|lập trình|github)\b|tự động hoá|tự động hóa/i],
  ['mmo', /\b(marketing|seo|ads?|quảng cáo)\b/i],
  ['news', /\b(news|tin|update|launch|ra mắt|released?|announc\w*|vừa|mới nhất|just|breaking|keynote|is here|tuần)\b/i],
  ['howto', /\b(how to|hướng dẫn|cách|tutorial|guide|tips?|mẹo|từ a|a-z|beginners?|người mới|khoá học|khóa học|course|step)\b/i],
];
const topicOf = (t: string, d: string) => TOPICS.find(([, re]) => re.test(t))?.[0] || d;
const isVi = (t: string) => /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(t);

const UA = { 'User-Agent': 'NEXORA (desktop app; reads public RSS)', Accept: 'application/atom+xml, application/xml;q=0.9, */*;q=0.5' };
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const dec = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m));
const cache = new Map<string, { at: number; items: VideoItem[] }>();
const TTL = 30 * 60_000;

function parse(xml: string, f: VFeed): VideoItem[] {
  return (xml.match(/<entry>[\s\S]*?<\/entry>/g) || []).map(e => {
    const g = (re: RegExp) => dec(re.exec(e)?.[1] || '').trim();
    const vid = g(/<yt:videoId>([^<]+)</);
    const link = g(/<link rel="alternate" href="([^"]+)"/) || `https://www.youtube.com/watch?v=${vid}`;
    const title = g(/<title>([^<]*)</); const desc = g(/<media:description>([\s\S]*?)<\/media:description>/).slice(0, 700);
    return { id: `yt:${vid}`, title, link, platform: 'youtube' as const, image: vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : null, date: Date.parse(g(/<published>([^<]+)</)) || 0,
      source: f.name, lang: f.lang, topic: topicOf(title, f.topic), short: /\/shorts\//.test(link), views: Number(g(/<media:statistics views="(\d+)"/)) || 0, desc, by: (f.mine ? 'mine' : 'feed') as VideoItem['by'] };
  }).filter(v => v.title && v.id !== 'yt:' && (!f.only || AI.test(`${v.title} ${v.desc.slice(0, 200)}`)));
}
async function fetchFeed(f: VFeed): Promise<VideoItem[]> {
  const c = cache.get(f.id); if (c && Date.now() - c.at < TTL) return c.items;
  try {
    const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${f.ch}`, { headers: UA, signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const items = parse(await r.text(), f); cache.set(f.id, { at: Date.now(), items }); return items;
  } catch (e) { log('warn', 'videos', `${f.id} failed`, String(e).slice(0, 100)); if (c) return c.items; throw e; }
}


// ---------- channels the user follows (kept on this Mac only) ----------
type MyCh = { ch: string; name: string; lang: VLang; topic: string; at: number };
const myChannels = (): MyCh[] => { const v = getSetting<MyCh[]>('videos.myChannels', []); return Array.isArray(v) ? v : []; };
const langOf = (t: string): VLang => /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(t) ? 'vi' : /[\u3040-\u30ff]/.test(t) ? 'ja' : /[\uac00-\ud7af]/.test(t) ? 'ko' : /[\u4e00-\u9fff]/.test(t) ? 'zh' : /[\u0900-\u097f]/.test(t) ? 'hi' : /[äöüß]|\b(und|der|die|das|mit|für)\b/i.test(t) ? 'de' : 'en';
/** Turn a channel link, @handle or any video link into the channel's id + name, checked against its public RSS. */
async function resolveChannel(input: string): Promise<MyCh> {
  let u = String(input || '').trim(); if (!u) throw new Error('Dán link kênh YouTube, @tên kênh hoặc link một video của kênh.');
  let ch = /\b(UC[\w-]{22})\b/.exec(u)?.[1] || '';
  if (!ch) {
    if (/^@[\w.-]+$/.test(u)) u = `https://www.youtube.com/${u}`;
    if (!/^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(u)) throw new Error('Chỉ nhận link YouTube (kênh, @tên kênh, hoặc video).');
    const r = await fetch(u, { headers: { 'User-Agent': 'NEXORA (desktop app)', 'Accept-Language': 'vi,en;q=0.8' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`YouTube trả về lỗi ${r.status} — kiểm tra lại link.`);
    const h = await r.text(); const isVideo = /watch\?|youtu\.be\/|\/shorts\//.test(u);
    ch = (isVideo ? /"videoDetails":\{[^}]*?"channelId":"(UC[\w-]{22})"/.exec(h)?.[1] : '') || /"externalId":"(UC[\w-]{22})"/.exec(h)?.[1] || /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/.exec(h)?.[1] || /"channelId":"(UC[\w-]{22})"/.exec(h)?.[1] || '';
    if (!ch) throw new Error('Không tìm thấy kênh từ link này.');
  }
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch}`, { headers: UA, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('Kênh này không có video công khai.');
  const x = await r.text(); const name = dec(/<author>\s*<name>([^<]+)</.exec(x)?.[1] || '').trim() || ch;
  const titles = (x.match(/<media:title>[^<]*</g) || []).map(t => dec(t.slice(13))).join(' \n ');
  const tc: Record<string, number> = {}; for (const t of titles.split(' \n ')) { const k = topicOf(t, 'howto'); tc[k] = (tc[k] || 0) + 1; }
  return { ch, name, lang: langOf(titles), topic: Object.entries(tc).sort((a, b) => b[1] - a[1])[0]?.[0] || 'howto', at: Date.now() };
}
export async function addChannel(input: string) {
  const c = await resolveChannel(input); const list = myChannels();
  if (list.some(x => x.ch === c.ch) || VFEEDS.some(f => f.ch === c.ch)) return { ...c, already: true };
  setSetting('videos.myChannels', [...list, c]); return { ...c, already: false };
}
export function removeChannel(ch: string) { setSetting('videos.myChannels', myChannels().filter(x => x.ch !== ch)); cache.delete(`my:${ch}`); return true; }
export const listMyChannels = () => myChannels();

export async function listFeeds(force = false) {
  if (force) cache.clear();
  const mine: VFeed[] = myChannels().filter(c => !VFEEDS.some(f => f.ch === c.ch)).map(c => ({ id: `my:${c.ch}`, name: c.name, ch: c.ch, lang: c.lang, topic: c.topic, mine: true }));
  const FEEDS = [...VFEEDS, ...mine];
  const res = await Promise.allSettled(FEEDS.map(fetchFeed));
  const items: VideoItem[] = []; const failed: string[] = [];
  res.forEach((r, i) => (r.status === 'fulfilled' ? items.push(...r.value) : failed.push(FEEDS[i].name)));
  const cut = Date.now() - 120 * 86400_000;
  return { items: items.filter(v => v.date > cut), failed, sources: FEEDS.map(f => f.name), mine: myChannels() };
}

// ---------- member-shared links ----------
const RULES: [Platform, RegExp][] = [
  ['youtube', /^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?(.*&)?v=|shorts\/|live\/)[\w-]{11}|youtu\.be\/[\w-]{11})/i],
];
export function platformOf(url: string): Platform | null { const u = String(url || '').trim(); return RULES.find(([, re]) => re.test(u))?.[0] || null; }
async function oembed(u: string) { const r = await fetch(u, { headers: { 'User-Agent': 'NEXORA (desktop app)' }, signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<any>; }
/** Title / author / thumbnail of a shared video link (public oEmbed where the platform has one, page tags otherwise). */
export async function videoMeta(url: string): Promise<{ url: string; platform: Platform; title: string; author: string; image: string | null }> {
  const u = String(url || '').trim().replace(/[?&](si|igsh|igshid|utm_[a-z]+|fbclid|mibextid|is_from_webapp|sender_device|_r|_t)=[^&#]*/gi, '').replace(/\?$/, '');
  const platform = platformOf(u);
  if (!platform) throw new Error('Chỉ nhận link video YouTube (video thường hoặc Shorts).');
  let title = '', author = '', image: string | null = null;
  try {
    if (platform === 'youtube') { const j = await oembed(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u)}`); title = j.title; author = j.author_name; image = j.thumbnail_url; }
    else if (platform === 'tiktok') { const j = await oembed(`https://www.tiktok.com/oembed?url=${encodeURIComponent(u)}`); title = j.title; author = j.author_name; image = j.thumbnail_url; }
    else if (platform === 'x') { const j = await oembed(`https://publish.twitter.com/oembed?omit_script=1&url=${encodeURIComponent(u)}`); author = j.author_name; title = dec(String(j.html || '').replace(/<a[^>]*>pic\.twitter[^<]*<\/a>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/—\s*[^—]*$/, '').trim(); }
    else { const p = await preview(u); title = p.title; image = p.image; }
  } catch (e) { log('info', 'videos', 'meta failed', platform, String(e).slice(0, 80)); }
  if (/^(instagram|facebook|x|tiktok|log ?in|đăng nhập|watch)$/i.test(String(title).trim())) title = ''; // a login wall, not the video's title
  return { url: u, platform, title: String(title || '').slice(0, 200), author: String(author || '').slice(0, 80), image: image && /^https:\/\//.test(image) ? image : null };
}
export const guessTopic = (t: string) => topicOf(t, 'howto');
export const guessLang = (t: string): 'vi' | 'en' => (isVi(t) ? 'vi' : 'en');

// ---------- "Dịch sang tiếng Việt": translate public video titles/descriptions only (never user data) ----------
const tcache = new Map<string, string>();
async function tr1(raw: string): Promise<string> {
  const t = String(raw || '').slice(0, 900);
  if (!t.trim() || isVi(t)) return t;
  if (tcache.has(t)) return tcache.get(t)!;
  try {
    const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=vi&dt=t&q=${encodeURIComponent(t)}`, { headers: { 'User-Agent': 'NEXORA (desktop app)' }, signal: AbortSignal.timeout(8000) });
    const j: any = r.ok ? await r.json() : null;
    const v = Array.isArray(j?.[0]) ? j[0].map((x: any) => x?.[0] || '').join('') : '';
    if (v) { tcache.set(t, v); if (tcache.size > 3000) tcache.delete(tcache.keys().next().value!); }
    return v || t;
  } catch { return t; }
}
export async function translateVi(texts: string[]): Promise<string[]> {
  const list = (texts || []).slice(0, 80); const out: string[] = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (i < list.length) { const k = i++; out[k] = await tr1(list[k]); } }));
  return out;
}
