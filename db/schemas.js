import mongoose from 'mongoose';
const {Schema}=mongoose;

const UserSchema=new Schema({
  id:{type:Number,required:true,unique:true,index:true},
  email:{type:String,sparse:true,unique:true},
  username:{type:String,required:true},
  password_hash:String,
  google_id:{type:String,sparse:true,unique:true},
  is_guest:{type:Boolean,default:false},
  guest_id:{type:String,sparse:true,unique:true},
  role:{type:String,default:'free'},
  created_at:{type:Date,default:Date.now},
  last_seen:{type:Date,default:Date.now}
});
UserSchema.index({email:1},{sparse:true});
UserSchema.index({google_id:1},{sparse:true});
UserSchema.index({guest_id:1},{sparse:true});

const ProfileSchema=new Schema({
  user_id:{type:Number,required:true,unique:true,index:true},
  bio:{type:String,default:''},
  interests:{type:String,default:''},
  avatar_url:{type:String,default:''},
  gender:{type:String,default:'everyone'},
  country:{type:String,default:'any'},
  city:{type:String,default:''},
  birth_date:String,
  age:Number,
  onboarding_completed:{type:Boolean,default:false},
  online_status:{type:Boolean,default:false},
  banned:{type:Boolean,default:false},
  ban_expires:{type:Date,default:null},
  ban_type:{type:String,enum:['temporary','permanent',null],default:null},
  ban_reason:{type:String,default:''}
});

const SessionSchema=new Schema({
  session_id:{type:String,required:true,unique:true,index:true},
  user_id:{type:Number,required:true,index:true},
  expires_at:{type:Date,required:true,index:true}
});
SessionSchema.index({expires_at:1},{expireAfterSeconds:0});

const ChatSessionSchema=new Schema({
  id:{type:Number,required:true,unique:true,index:true},
  user1_id:{type:Number,required:true,index:true},
  user2_id:{type:Number,required:true,index:true},
  started_at:{type:Date,default:Date.now},
  ended_at:Date,
  chat_type:{type:String,default:'text'}
});
ChatSessionSchema.index({user1_id:1,user2_id:1});

const MessageSchema=new Schema({
  session_id:{type:Number,required:true,index:true},
  sender_id:{type:Number,required:true},
  content:{type:String,required:true},
  sent_at:{type:Date,default:Date.now}
});
MessageSchema.index({session_id:1,sent_at:1});

const BlockedUserSchema=new Schema({
  blocker_id:{type:Number,required:true,index:true},
  blocked_id:{type:Number,required:true,index:true},
  created_at:{type:Date,default:Date.now}
});
BlockedUserSchema.index({blocker_id:1,blocked_id:1},{unique:true});

const UserReportSchema=new Schema({
  reporter_id:{type:Number,required:true,index:true},
  reported_id:{type:Number,required:true,index:true},
  category:{type:String,required:true,enum:['nudity','fake_camera','spam','harassment','abuse','underage','violence','bot_fake','other'],index:true},
  description:{type:String,default:''},
  reason:String,
  details:String,
  screenshot:String,
  evidence:[{type:String}],
  chat_type:{type:String,enum:['video','text'],default:'text'},
  session_id:String,
  reporter_ip:String,
  status:{type:String,enum:['pending','under_review','warned','temp_banned','permanently_banned','dismissed'],default:'pending',index:true},
  priority:{type:String,enum:['low','medium','high','critical'],default:'medium'},
  admin_notes:String,
  actioned_by:Number,
  actioned_at:Date,
  moderation_action:{type:String,enum:['dismiss','warn','temp_ban','perma_ban',null],default:null},
  ban_duration:Number,
  ban_expires:Date,
  created_at:{type:Date,default:Date.now}
});
UserReportSchema.index({status:1,created_at:-1});
UserReportSchema.index({reporter_id:1,reported_id:1,created_at:-1});

const MatchingPrefSchema=new Schema({
  session_id:{type:String,required:true,unique:true},
  user_id:{type:Number,required:true},
  gender:{type:String,default:'everyone'},
  country:{type:String,default:'any'},
  interests:{type:String,default:''},
  updated_at:{type:Date,default:Date.now}
});

const LoveScoreSchema=new Schema({
  user_id:{type:Number,required:true,unique:true,index:true},
  count:{type:Number,default:0},
  updated_at:{type:Date,default:Date.now}
});

const UserLoveSchema=new Schema({
  lover_id:{type:Number,required:true},
  loved_id:{type:Number,required:true},
  created_at:{type:Date,default:Date.now}
});
UserLoveSchema.index({lover_id:1,loved_id:1},{unique:true});

const FriendRequestSchema=new Schema({
  id:{type:Number,unique:true,index:true},
  sender_id:{type:Number,required:true,index:true},
  receiver_id:{type:Number,required:true,index:true},
  status:{type:String,default:'pending'},
  created_at:{type:Date,default:Date.now},
  updated_at:{type:Date,default:Date.now}
});
FriendRequestSchema.index({sender_id:1,receiver_id:1},{unique:true});
FriendRequestSchema.index({receiver_id:1,status:1});

const FriendSchema=new Schema({
  user_id:{type:Number,required:true,index:true},
  friend_id:{type:Number,required:true,index:true},
  created_at:{type:Date,default:Date.now}
});
FriendSchema.index({user_id:1,friend_id:1},{unique:true});

const PrivateMessageSchema=new Schema({
  sender_id:{type:Number,required:true,index:true},
  receiver_id:{type:Number,required:true,index:true},
  content:{type:String,required:true},
  message_type:{type:String,default:'text'},
  is_read:{type:Boolean,default:false},
  created_at:{type:Date,default:Date.now}
});
PrivateMessageSchema.index({sender_id:1,receiver_id:1,created_at:1});
PrivateMessageSchema.index({receiver_id:1,is_read:1});

const NotificationSchema=new Schema({
  user_id:{type:Number,required:true,index:true},
  type:{type:String,required:true},
  from_user_id:Number,
  reference_id:Number,
  content:String,
  is_read:{type:Boolean,default:false},
  created_at:{type:Date,default:Date.now}
});
NotificationSchema.index({user_id:1,is_read:1,created_at:-1});

const FeedbackSchema=new Schema({
  user_id:Number,
  feedback:{type:String,required:true},
  created_at:{type:Date,default:Date.now}
});

const CounterSchema=new Schema({
  _id:String,
  seq:{type:Number,default:0}
});

export const User=mongoose.model('User',UserSchema);
export const Profile=mongoose.model('Profile',ProfileSchema);
export const Session=mongoose.model('Session',SessionSchema);
export const ChatSession=mongoose.model('ChatSession',ChatSessionSchema);
export const Message=mongoose.model('Message',MessageSchema);
export const BlockedUser=mongoose.model('BlockedUser',BlockedUserSchema);
export const UserReport=mongoose.model('UserReport',UserReportSchema);
export const MatchingPref=mongoose.model('MatchingPref',MatchingPrefSchema);
export const LoveScore=mongoose.model('LoveScore',LoveScoreSchema);
export const UserLove=mongoose.model('UserLove',UserLoveSchema);
export const FriendRequest=mongoose.model('FriendRequest',FriendRequestSchema);
export const Friend=mongoose.model('Friend',FriendSchema);
export const PrivateMessage=mongoose.model('PrivateMessage',PrivateMessageSchema);
export const Notification=mongoose.model('Notification',NotificationSchema);
export const Feedback=mongoose.model('Feedback',FeedbackSchema);
export const Counter=mongoose.model('Counter',CounterSchema);
